/**
 * User Settings Service
 * Manages user preferences syncing between local storage and Supabase cloud
 *
 * Local-first pattern:
 * 1. Update localStorage immediately (instant UX)
 * 2. Sync to cloud asynchronously with error handling (never blocks UX)
 * 3. On login, fetch cloud settings and merge with local
 */

import { supabase } from '../lib/supabase';
import { safeLocalStorageGet, safeLocalStorageSet } from '../runtime/storage/local-store';
import { getScopedStorageKey } from '../runtime/storage/user-scope';
import { UserSettings } from '../types/movie';
import {
    hasCompletedGuestImport,
    markGuestImportCompleted,
    readScopedStorageValueForUser,
} from './account-sync';
import {
    beginCloudSyncDomain,
    completeCloudSyncDomain,
    failCloudSyncDomain,
    markCloudSyncDomainPending,
} from "./cloud-sync-status";
import { withRetry, type LibrarySyncMode } from './cloud';

const SETTINGS_STORAGE_KEY = 'cyphim_user_settings_v1';
const SETTINGS_PENDING_KEY = 'cyphim_user_settings_pending_v1';
const SETTINGS_GUEST_IMPORT_DOMAIN = 'user-settings';
export const USER_SETTINGS_SYNCED_EVENT = 'cyphim:user-settings-synced';

export interface UserSettingsSyncResult {
    userId: string;
    settings: Omit<UserSettings, 'user_id'>;
    source: 'local' | 'cloud' | 'merged';
    localUpdatedAt: string | null;
    cloudUpdatedAt: string | null;
    didUpdateLocal: boolean;
    didWriteCloud: boolean;
}

interface UserSettingsSyncOptions {
    mode?: LibrarySyncMode;
}

/**
 * Default user settings
 */
export const DEFAULT_USER_SETTINGS: Omit<UserSettings, 'user_id'> = {
    quality: 'auto',
    language: 'vi',
    subtitle_lang: 'vi',
    autoplay: true,
    resume_behavior: 'auto',
    autoplay_countdown_seconds: 5,
    theme: 'dark',
    app_tone: 'ember',
    volume: 100,
    home_spotlight_source: 'continue',
    home_preview_density: 'comfortable',
    catalog_default_list_type: 'phim-moi-cap-nhat',
    catalog_default_sort_field: 'modified.time',
    catalog_default_sort_type: 'desc',
    catalog_default_country: '',
    catalog_default_category: '',
};

const RESUME_BEHAVIORS = new Set(['auto', 'restart']);
const AUTOPLAY_COUNTDOWN_SECONDS = new Set([5, 10, 15]);
const APP_TONES = new Set(['ember', 'gold', 'ocean', 'jade', 'violet', 'wine', 'mono']);
const HOME_SPOTLIGHT_SOURCES = new Set(['continue', 'favorites']);
const HOME_PREVIEW_DENSITIES = new Set(['compact', 'comfortable']);
const CATALOG_LIST_TYPES = new Set(['phim-moi-cap-nhat', 'phim-bo', 'phim-le', 'hoat-hinh', 'tv-shows', 'subteam']);
const CATALOG_SORT_FIELDS = new Set(['modified.time', '_id', 'year']);
const CATALOG_SORT_TYPES = new Set(['asc', 'desc']);

function isAndroidTauriRuntime(): boolean {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        return false;
    }

    return '__TAURI_INTERNALS__' in window && /android/i.test(navigator.userAgent || '');
}

function normalizeTheme(theme: unknown): 'dark' {
    return theme === 'dark' ? 'dark' : 'dark';
}

function normalizeUpdatedAt(value: unknown): string | undefined {
    if (typeof value !== 'string' || !value.trim()) {
        return undefined;
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        return undefined;
    }

    return parsed.toISOString();
}

function normalizeResumeBehavior(value: unknown): Omit<UserSettings, 'user_id'>['resume_behavior'] {
    return RESUME_BEHAVIORS.has(String(value)) ? value as Omit<UserSettings, 'user_id'>['resume_behavior'] : 'auto';
}

function normalizeAppTone(value: unknown): Omit<UserSettings, 'user_id'>['app_tone'] {
    return APP_TONES.has(String(value)) ? value as Omit<UserSettings, 'user_id'>['app_tone'] : 'ember';
}

function normalizeAutoplayCountdownSeconds(value: unknown): Omit<UserSettings, 'user_id'>['autoplay_countdown_seconds'] {
    const parsed = Number(value);
    return AUTOPLAY_COUNTDOWN_SECONDS.has(parsed) ? parsed as Omit<UserSettings, 'user_id'>['autoplay_countdown_seconds'] : 5;
}

function normalizeHomeSpotlightSource(value: unknown): Omit<UserSettings, 'user_id'>['home_spotlight_source'] {
    return HOME_SPOTLIGHT_SOURCES.has(String(value)) ? value as Omit<UserSettings, 'user_id'>['home_spotlight_source'] : 'continue';
}

function normalizeHomePreviewDensity(value: unknown): Omit<UserSettings, 'user_id'>['home_preview_density'] {
    return HOME_PREVIEW_DENSITIES.has(String(value)) ? value as Omit<UserSettings, 'user_id'>['home_preview_density'] : 'comfortable';
}

function normalizeCatalogDefaultListType(value: unknown): Omit<UserSettings, 'user_id'>['catalog_default_list_type'] {
    return CATALOG_LIST_TYPES.has(String(value)) ? value as Omit<UserSettings, 'user_id'>['catalog_default_list_type'] : 'phim-moi-cap-nhat';
}

function normalizeCatalogDefaultSortField(value: unknown): Omit<UserSettings, 'user_id'>['catalog_default_sort_field'] {
    return CATALOG_SORT_FIELDS.has(String(value)) ? value as Omit<UserSettings, 'user_id'>['catalog_default_sort_field'] : 'modified.time';
}

function normalizeCatalogDefaultSortType(value: unknown): Omit<UserSettings, 'user_id'>['catalog_default_sort_type'] {
    return CATALOG_SORT_TYPES.has(String(value)) ? value as Omit<UserSettings, 'user_id'>['catalog_default_sort_type'] : 'desc';
}

function normalizeOptionalText(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function normalizeUserSettings(
    settings: Partial<Omit<UserSettings, 'user_id'>>
): Omit<UserSettings, 'user_id'> {
    const defaults = DEFAULT_USER_SETTINGS;
    return {
        ...defaults,
        ...settings,
        theme: normalizeTheme(settings.theme),
        app_tone: normalizeAppTone(settings.app_tone),
        resume_behavior: normalizeResumeBehavior(settings.resume_behavior),
        autoplay_countdown_seconds: normalizeAutoplayCountdownSeconds(settings.autoplay_countdown_seconds),
        home_spotlight_source: normalizeHomeSpotlightSource(settings.home_spotlight_source),
        home_preview_density: normalizeHomePreviewDensity(settings.home_preview_density),
        catalog_default_list_type: normalizeCatalogDefaultListType(settings.catalog_default_list_type),
        catalog_default_sort_field: normalizeCatalogDefaultSortField(settings.catalog_default_sort_field),
        catalog_default_sort_type: normalizeCatalogDefaultSortType(settings.catalog_default_sort_type),
        catalog_default_country: normalizeOptionalText(settings.catalog_default_country),
        catalog_default_category: normalizeOptionalText(settings.catalog_default_category),
        updated_at: normalizeUpdatedAt(settings.updated_at),
    };
}

function toComparableSettings(settings: Partial<Omit<UserSettings, 'user_id'>>): Omit<UserSettings, 'user_id' | 'updated_at'> {
    const comparable = { ...normalizeUserSettings(settings) };
    delete comparable.updated_at;
    return comparable;
}

function getSettingsTimestamp(settings: Partial<Omit<UserSettings, 'user_id'>> | null | undefined): number {
    if (!settings) {
        return 0;
    }

    const normalized = normalizeUpdatedAt(settings.updated_at);
    return normalized ? Date.parse(normalized) : 0;
}

function compareSettingsFreshness(
    local: Partial<Omit<UserSettings, 'user_id'>> | null | undefined,
    cloud: Partial<Omit<UserSettings, 'user_id'>> | null | undefined
): number {
    const localTimestamp = getSettingsTimestamp(local);
    const cloudTimestamp = getSettingsTimestamp(cloud);

    if (localTimestamp && cloudTimestamp) {
        if (localTimestamp === cloudTimestamp) return 0;
        return localTimestamp > cloudTimestamp ? 1 : -1;
    }

    if (localTimestamp) return 1;
    if (cloudTimestamp) return -1;
    return 0;
}

function areUserSettingsEquivalent(
    left: Partial<Omit<UserSettings, 'user_id'>> | null | undefined,
    right: Partial<Omit<UserSettings, 'user_id'>> | null | undefined
): boolean {
    if (!left || !right) {
        return false;
    }

    return JSON.stringify(toComparableSettings(left)) === JSON.stringify(toComparableSettings(right));
}

function emitUserSettingsSynced(result: UserSettingsSyncResult): void {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
        return;
    }

    window.dispatchEvent(new CustomEvent<UserSettingsSyncResult>(USER_SETTINGS_SYNCED_EVENT, {
        detail: result,
    }));
}

export function subscribeToUserSettingsSync(
    listener: (result: UserSettingsSyncResult) => void
): () => void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
        return () => {};
    }

    const handler = (event: Event) => {
        const customEvent = event as CustomEvent<UserSettingsSyncResult>;
        if (!customEvent.detail) {
            return;
        }
        listener(customEvent.detail);
    };

    window.addEventListener(USER_SETTINGS_SYNCED_EVENT, handler as EventListener);
    return () => {
        window.removeEventListener(USER_SETTINGS_SYNCED_EVENT, handler as EventListener);
    };
}

export function getDefaultUserSettings(): Omit<UserSettings, 'user_id'> {
    if (isAndroidTauriRuntime()) {
        return {
            ...DEFAULT_USER_SETTINGS,
            theme: 'dark',
        };
    }

    return DEFAULT_USER_SETTINGS;
}

// ============================================================================
// LOCAL STORAGE HELPERS
// ============================================================================

/**
 * Get user settings from localStorage
 */
export function getLocalUserSettings(): Omit<UserSettings, 'user_id'> {
    const parsed = safeLocalStorageGet<Partial<Omit<UserSettings, 'user_id'>> | null>(getScopedStorageKey(SETTINGS_STORAGE_KEY), null);
    if (!parsed) return getDefaultUserSettings();
    return normalizeUserSettings(parsed);
}

/**
 * Save user settings to localStorage
 */
export function setLocalUserSettings(
    settings: Omit<UserSettings, 'user_id'>
): void {
    const stored = safeLocalStorageSet(getScopedStorageKey(SETTINGS_STORAGE_KEY), normalizeUserSettings(settings));
    if (!stored) {
        console.error('Failed to save local user settings');
    }
}

function getPendingUserSettings(): Omit<UserSettings, 'user_id'> | null {
    const pending = safeLocalStorageGet<Partial<Omit<UserSettings, 'user_id'>> | null>(getScopedStorageKey(SETTINGS_PENDING_KEY), null);
    return pending ? normalizeUserSettings(pending) : null;
}

export function getPendingUserSettingsSyncCount(): number {
    return getPendingUserSettings() ? 1 : 0;
}

function setPendingUserSettings(settings: Omit<UserSettings, 'user_id'> | null): void {
    if (!settings) {
        safeLocalStorageSet(getScopedStorageKey(SETTINGS_PENDING_KEY), null);
        return;
    }

    safeLocalStorageSet(getScopedStorageKey(SETTINGS_PENDING_KEY), normalizeUserSettings(settings));
}

/**
 * Update single setting key in localStorage
 */
export function updateLocalUserSetting(
    key: keyof Omit<UserSettings, 'user_id' | 'updated_at'>,
    value: unknown
): void {
    const current = getLocalUserSettings();
    setLocalUserSettings({
        ...current,
        [key]: value,
        updated_at: new Date().toISOString(),
    });
}

/**
 * Merge cloud settings with local (cloud takes precedence if newer)
 */
export function mergeUserSettings(
    local: Omit<UserSettings, 'user_id'>,
    cloud: Omit<UserSettings, 'user_id'>
): Omit<UserSettings, 'user_id'> {
    const freshness = compareSettingsFreshness(local, cloud);

    if (freshness > 0) {
        return normalizeUserSettings({
            ...cloud,
            ...local,
            updated_at: normalizeUpdatedAt(local.updated_at),
        });
    }

    if (freshness < 0) {
        return normalizeUserSettings({
            ...local,
            ...cloud,
            updated_at: normalizeUpdatedAt(cloud.updated_at),
        });
    }

    return normalizeUserSettings({
        ...local,
        ...cloud,
        updated_at: normalizeUpdatedAt(cloud.updated_at) || normalizeUpdatedAt(local.updated_at),
    });
}

// ============================================================================
// CLOUD OPERATIONS
// ============================================================================

/**
 * Fetch user settings from Supabase
 * Called during login/app startup
 */
export async function cloudGetUserSettings(
    userId: string
): Promise<Omit<UserSettings, 'user_id'> | null> {
    if (!userId) return null;

    try {
        const { data, error } = await supabase
            .from('user_settings')
            .select('*')
            .eq('user_id', userId)
            .single();

        if (error) {
            if (error.code === 'PGRST116') {
                // Not found - this is expected for new users
                return null;
            }
            console.error('Failed to fetch user settings:', error);
            return null;
        }

        if (data) {
            const settings = { ...(data as UserSettings) } as Partial<UserSettings>;
            delete settings.user_id;
            return normalizeUserSettings(settings as Partial<Omit<UserSettings, 'user_id'>>);
        }

        return null;
    } catch (error) {
        console.error('Error fetching user settings from cloud:', error);
        return null;
    }
}

/**
 * Save/update user settings in Supabase (with retry)
 * Uses upsert to handle both create and update
 */
export async function cloudUpsertUserSettings(
    userId: string,
    settings: Omit<UserSettings, 'user_id'>
): Promise<boolean> {
    if (!userId) return false;

    const payload = {
        user_id: userId,
        ...settings,
        updated_at: normalizeUpdatedAt(settings.updated_at) || new Date().toISOString(),
    };

    const upsertTask = async (): Promise<void> => {
        const { error } = await supabase
            .from('user_settings')
            .upsert([payload], { onConflict: 'user_id' });

        if (error) {
            throw new Error(`Upsert failed: ${error.message}`);
        }
    };

    try {
        await withRetry(upsertTask, 2);
        return true;
    } catch (error) {
        console.error('Failed to upsert user settings after retries:', error);
        return false;
    }
}

/**
 * Delete/reset user settings in Supabase
 */
export async function cloudResetUserSettings(
    userId: string
): Promise<boolean> {
    if (!userId) return false;

    try {
        const { error } = await supabase
            .from('user_settings')
            .delete()
            .eq('user_id', userId);

        if (error) {
            console.error('Failed to delete user settings:', error);
            return false;
        }

        return true;
    } catch (error) {
        console.error('Error resetting user settings:', error);
        return false;
    }
}

// ============================================================================
// SYNC ORCHESTRATION
// ============================================================================

/**
 * Sync user settings: fetch cloud and merge with local
 * Called during login in AuthContext
 */
export async function syncUserSettings(userId: string, options: UserSettingsSyncOptions = {}): Promise<UserSettingsSyncResult | null> {
    void options;
    if (!userId) return null;

    const localSettings = getLocalUserSettings();
    const pendingSettings = getPendingUserSettings();
    const cloudEnabled = true;
    markCloudSyncDomainPending("userSettings", {
        pendingCount: pendingSettings ? 1 : 0,
        cloudUserId: userId,
        cloudEnabled,
        retryable: true,
    });
    beginCloudSyncDomain("userSettings", {
        pendingCount: pendingSettings ? 1 : 0,
        cloudUserId: userId,
        cloudEnabled,
    });
    const cloudSettings = await cloudGetUserSettings(userId);

    if (pendingSettings) {
        if (cloudSettings && compareSettingsFreshness(pendingSettings, cloudSettings) < 0) {
            const didUpdateLocal = !areUserSettingsEquivalent(localSettings, cloudSettings)
                || normalizeUpdatedAt(localSettings.updated_at) !== normalizeUpdatedAt(cloudSettings.updated_at);
            setLocalUserSettings(cloudSettings);
            setPendingUserSettings(null);
            const result: UserSettingsSyncResult = {
                userId,
                settings: cloudSettings,
                source: 'cloud',
                localUpdatedAt: normalizeUpdatedAt(localSettings.updated_at) || null,
                cloudUpdatedAt: normalizeUpdatedAt(cloudSettings.updated_at) || null,
                didUpdateLocal,
                didWriteCloud: false,
            };
            if (didUpdateLocal) {
                emitUserSettingsSynced(result);
            }
            completeCloudSyncDomain("userSettings", {
                pendingCount: 0,
                cloudUserId: userId,
                cloudEnabled,
            });
            return result;
        }

        const didWriteCloud = await cloudUpsertUserSettings(userId, pendingSettings);
        if (didWriteCloud) {
            setPendingUserSettings(null);
            completeCloudSyncDomain("userSettings", {
                pendingCount: 0,
                cloudUserId: userId,
                cloudEnabled,
            });
        } else {
            failCloudSyncDomain("userSettings", new Error("Không thể ghi user settings lên cloud."), {
                pendingCount: 1,
                cloudUserId: userId,
                cloudEnabled,
                retryable: true,
            });
        }

        return {
            userId,
            settings: localSettings,
            source: 'local',
            localUpdatedAt: normalizeUpdatedAt(localSettings.updated_at) || null,
            cloudUpdatedAt: normalizeUpdatedAt(cloudSettings?.updated_at) || null,
            didUpdateLocal: false,
            didWriteCloud,
        };
    }

    if (!cloudSettings) {
        const hasLocalTimestamp = Boolean(normalizeUpdatedAt(localSettings.updated_at));
        const didWriteCloud = hasLocalTimestamp ? await cloudUpsertUserSettings(userId, localSettings) : false;
        if (!hasLocalTimestamp || didWriteCloud) {
            completeCloudSyncDomain("userSettings", {
                pendingCount: 0,
                cloudUserId: userId,
                cloudEnabled,
            });
        } else {
            failCloudSyncDomain("userSettings", new Error("Không thể ghi user settings lên cloud."), {
                pendingCount: 1,
                cloudUserId: userId,
                cloudEnabled,
                retryable: true,
            });
        }
        return {
            userId,
            settings: localSettings,
            source: 'local',
            localUpdatedAt: normalizeUpdatedAt(localSettings.updated_at) || null,
            cloudUpdatedAt: null,
            didUpdateLocal: false,
            didWriteCloud,
        };
    }

    if (compareSettingsFreshness(localSettings, cloudSettings) > 0) {
        const didWriteCloud = await cloudUpsertUserSettings(userId, localSettings);
        if (didWriteCloud) {
            completeCloudSyncDomain("userSettings", {
                pendingCount: 0,
                cloudUserId: userId,
                cloudEnabled,
            });
        } else {
            failCloudSyncDomain("userSettings", new Error("Không thể ghi user settings lên cloud."), {
                pendingCount: 1,
                cloudUserId: userId,
                cloudEnabled,
                retryable: true,
            });
        }
        return {
            userId,
            settings: localSettings,
            source: 'local',
            localUpdatedAt: normalizeUpdatedAt(localSettings.updated_at) || null,
            cloudUpdatedAt: normalizeUpdatedAt(cloudSettings.updated_at) || null,
            didUpdateLocal: false,
            didWriteCloud,
        };
    }

    const didUpdateLocal = !areUserSettingsEquivalent(localSettings, cloudSettings)
        || normalizeUpdatedAt(localSettings.updated_at) !== normalizeUpdatedAt(cloudSettings.updated_at);

    setLocalUserSettings(cloudSettings);
    const result: UserSettingsSyncResult = {
        userId,
        settings: cloudSettings,
        source: 'cloud',
        localUpdatedAt: normalizeUpdatedAt(localSettings.updated_at) || null,
        cloudUpdatedAt: normalizeUpdatedAt(cloudSettings.updated_at) || null,
        didUpdateLocal,
        didWriteCloud: false,
    };

    if (didUpdateLocal) {
        emitUserSettingsSynced(result);
    }

    completeCloudSyncDomain("userSettings", {
        pendingCount: 0,
        cloudUserId: userId,
        cloudEnabled,
    });
    return result;
}

/**
 * Called whenever user updates a setting (quality, subtitle, autoplay, etc)
 * Updates local immediately, then syncs to cloud async
 */
export async function updateAndSyncSetting(
    userId: string,
    key: keyof Omit<UserSettings, 'user_id' | 'updated_at'>,
    value: unknown
): Promise<void> {
    updateLocalUserSetting(key, value);
    const current = getLocalUserSettings();
    if (!userId) return;

    setPendingUserSettings(current);
    markCloudSyncDomainPending("userSettings", {
        pendingCount: 1,
        cloudUserId: userId,
        cloudEnabled: true,
        retryable: true,
    });
    cloudUpsertUserSettings(userId, current)
        .then((didSync) => {
            if (didSync) {
                setPendingUserSettings(null);
                completeCloudSyncDomain("userSettings", {
                    pendingCount: 0,
                    cloudUserId: userId,
                    cloudEnabled: true,
                });
            } else {
                failCloudSyncDomain("userSettings", new Error("Không thể ghi user settings lên cloud."), {
                    pendingCount: 1,
                    cloudUserId: userId,
                    cloudEnabled: true,
                    retryable: true,
                });
            }
        })
        .catch((err) => {
            console.error('Failed to sync setting to cloud:', err);
            failCloudSyncDomain("userSettings", err, {
                pendingCount: 1,
                cloudUserId: userId,
                cloudEnabled: true,
                retryable: true,
            });
        });
}

export function migrateGuestUserSettingsToAccount(userId: string): void {
    if (!userId || hasCompletedGuestImport(SETTINGS_GUEST_IMPORT_DOMAIN, userId)) {
        return;
    }

    const guestSettings = readScopedStorageValueForUser<Partial<Omit<UserSettings, 'user_id'>> | null>(SETTINGS_STORAGE_KEY, null, null);
    if (guestSettings) {
        const currentSettings = getLocalUserSettings();
        const normalizedGuestSettings = normalizeUserSettings(guestSettings);
        const nextSettings = compareSettingsFreshness(currentSettings, normalizedGuestSettings) >= 0
            ? currentSettings
            : normalizedGuestSettings;
        setLocalUserSettings(nextSettings);
        if (!areUserSettingsEquivalent(nextSettings, getDefaultUserSettings())) {
            setPendingUserSettings(nextSettings);
        }
    }

    markGuestImportCompleted(SETTINGS_GUEST_IMPORT_DOMAIN, userId);
}
