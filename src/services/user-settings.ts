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
import { withRetry } from './cloud';

const SETTINGS_STORAGE_KEY = 'cyphim_user_settings_v1';

/**
 * Default user settings
 */
export const DEFAULT_USER_SETTINGS: Omit<UserSettings, 'user_id'> = {
    quality: 'auto',
    language: 'vi',
    subtitle_lang: 'vi',
    autoplay: true,
    theme: 'dark',
    volume: 100,
};

function isAndroidTauriRuntime(): boolean {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') {
        return false;
    }

    return '__TAURI_INTERNALS__' in window && /android/i.test(navigator.userAgent || '');
}

function normalizeTheme(theme: unknown): 'dark' {
    return theme === 'dark' ? 'dark' : 'dark';
}

function normalizeUserSettings(
    settings: Partial<Omit<UserSettings, 'user_id'>>
): Omit<UserSettings, 'user_id'> {
    const defaults = DEFAULT_USER_SETTINGS;
    return {
        ...defaults,
        ...settings,
        theme: normalizeTheme(settings.theme),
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

/**
 * Update single setting key in localStorage
 */
export function updateLocalUserSetting(
    key: keyof Omit<UserSettings, 'user_id' | 'updated_at'>,
    value: unknown
): void {
    const current = getLocalUserSettings();
    setLocalUserSettings({ ...current, [key]: value });
}

/**
 * Merge cloud settings with local (cloud takes precedence if newer)
 */
export function mergeUserSettings(
    local: Omit<UserSettings, 'user_id'>,
    cloud: Omit<UserSettings, 'user_id' | 'updated_at'>
): Omit<UserSettings, 'user_id'> {
    // Cloud settings have final say
    return normalizeUserSettings({ ...local, ...cloud });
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
            delete settings.updated_at;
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
    settings: Omit<UserSettings, 'user_id' | 'updated_at'>
): Promise<boolean> {
    if (!userId) return false;

    const payload = {
        user_id: userId,
        ...settings,
        updated_at: new Date().toISOString(),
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
export async function syncUserSettings(userId: string): Promise<void> {
    if (!userId) return;

    // Fetch cloud settings
    const cloudSettings = await cloudGetUserSettings(userId);

    // Get local settings
    const localSettings = getLocalUserSettings();

    // Merge: cloud takes precedence
    const merged = cloudSettings
        ? mergeUserSettings(localSettings, cloudSettings)
        : localSettings;

    // Update local with merged result
    setLocalUserSettings(merged);

    // Sync local back to cloud (in case local had newer values)
    // Fire and forget - don't block on this
    cloudUpsertUserSettings(userId, merged).catch((err) => {
        console.error('Background sync of user settings failed:', err);
        // This is non-critical; local is already updated
    });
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
    // 1. Update local immediately (instant UX)
    updateLocalUserSetting(key, value);

    // 2. Sync to cloud async (never blocks)
    if (!userId) return;

    const current = getLocalUserSettings();
    cloudUpsertUserSettings(userId, current).catch((err) => {
        console.error('Failed to sync setting to cloud:', err);
    });
}
