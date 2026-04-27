/**
 * SettingsContext
 * Provides user preference settings to the entire app
 * Syncs with Supabase cloud automatically
 */

import React, {
    createContext,
    ReactNode,
    useCallback,
    useContext,
    useEffect,
    useState,
} from 'react';
import {
    getDefaultUserSettings,
    getLocalUserSettings,
    setLocalUserSettings,
    subscribeToUserSettingsSync,
    updateAndSyncSetting,
} from '../services/user-settings';
import {
    AppTone,
    AutoplayCountdownSeconds,
    CatalogDefaultListType,
    CatalogDefaultSortField,
    CatalogDefaultSortType,
    HomePreviewDensity,
    HomeSpotlightSource,
    ResumeBehavior,
    Theme,
    UserSettings,
    VideoQuality,
} from '../types/movie';
import { useAuth } from './AuthContext';

type SettingsContextType = {
    settings: Omit<UserSettings, 'user_id'>;
    updateQuality: (quality: VideoQuality) => Promise<void>;
    updateLanguage: (language: string) => Promise<void>;
    updateSubtitleLang: (lang: string) => Promise<void>;
    updateAutoplay: (enabled: boolean) => Promise<void>;
    updateResumeBehavior: (behavior: ResumeBehavior) => Promise<void>;
    updateAutoplayCountdownSeconds: (seconds: AutoplayCountdownSeconds) => Promise<void>;
    updateTheme: (theme: Theme) => Promise<void>;
    updateAppTone: (tone: AppTone) => Promise<void>;
    updateVolume: (volume: number) => Promise<void>;
    updateHomeSpotlightSource: (source: HomeSpotlightSource) => Promise<void>;
    updateHomePreviewDensity: (density: HomePreviewDensity) => Promise<void>;
    updateCatalogDefaultListType: (listType: CatalogDefaultListType) => Promise<void>;
    updateCatalogDefaultSort: (sortField: CatalogDefaultSortField, sortType: CatalogDefaultSortType) => Promise<void>;
    updateCatalogDefaultCountry: (country: string) => Promise<void>;
    updateCatalogDefaultCategory: (category: string) => Promise<void>;
    resetSettings: () => Promise<void>;
    loading: boolean;
};

const SettingsContext = createContext<SettingsContextType | undefined>(
    undefined
);

function applyTheme(theme: Theme): void {
    const root = document.documentElement;
    const resolvedTheme: Theme = theme === 'dark' ? 'dark' : 'dark';
    root.setAttribute('data-theme', resolvedTheme);
    root.style.colorScheme = resolvedTheme;
}

function applyAppTone(tone: AppTone): void {
    document.documentElement.setAttribute('data-tone', tone);
}

export const SettingsProvider: React.FC<{ children: ReactNode }> = ({
    children,
}) => {
    const { user } = useAuth();
    const defaultSettings = getDefaultUserSettings();
    const [settings, setSettings] = useState<Omit<UserSettings, 'user_id'>>(
        defaultSettings
    );
    const [loading, setLoading] = useState(true);

    const applySettingsSnapshot = useCallback((nextSettings: Omit<UserSettings, 'user_id'>) => {
        setSettings(nextSettings);
        applyTheme(nextSettings.theme);
        applyAppTone(nextSettings.app_tone);
    }, []);

    // Rehydrate settings whenever the auth storage scope changes.
    useEffect(() => {
        const localSettings = getLocalUserSettings();
        applySettingsSnapshot(localSettings);
        setLoading(false);
    }, [applySettingsSnapshot, user?.id]);

    // Apply cloud-merged settings after sync completes without requiring a full reload.
    useEffect(() => {
        return subscribeToUserSettingsSync((result) => {
            if ((result.userId || '') !== (user?.id || '')) {
                return;
            }
            applySettingsSnapshot(result.settings);
        });
    }, [applySettingsSnapshot, user?.id]);

    // Public methods for updating settings
    const updateQuality = async (quality: VideoQuality): Promise<void> => {
        setSettings((prev) => ({ ...prev, quality }));
        await updateAndSyncSetting(user?.id || '', 'quality', quality);
    };

    const updateLanguage = async (language: string): Promise<void> => {
        setSettings((prev) => ({ ...prev, language }));
        await updateAndSyncSetting(user?.id || '', 'language', language);
    };

    const updateSubtitleLang = async (lang: string): Promise<void> => {
        setSettings((prev) => ({ ...prev, subtitle_lang: lang }));
        await updateAndSyncSetting(user?.id || '', 'subtitle_lang', lang);
    };

    const updateAutoplay = async (enabled: boolean): Promise<void> => {
        setSettings((prev) => ({ ...prev, autoplay: enabled }));
        await updateAndSyncSetting(user?.id || '', 'autoplay', enabled);
    };

    const updateResumeBehavior = async (behavior: ResumeBehavior): Promise<void> => {
        setSettings((prev) => ({ ...prev, resume_behavior: behavior }));
        await updateAndSyncSetting(user?.id || '', 'resume_behavior', behavior);
    };

    const updateAutoplayCountdownSeconds = async (seconds: AutoplayCountdownSeconds): Promise<void> => {
        setSettings((prev) => ({ ...prev, autoplay_countdown_seconds: seconds }));
        await updateAndSyncSetting(user?.id || '', 'autoplay_countdown_seconds', seconds);
    };

    const updateTheme: SettingsContextType['updateTheme'] = async () => {
        const resolvedTheme: Theme = 'dark';
        setSettings((prev) => ({ ...prev, theme: resolvedTheme }));
        applyTheme(resolvedTheme);
        await updateAndSyncSetting(user?.id || '', 'theme', resolvedTheme);
    };

    const updateAppTone = async (tone: AppTone): Promise<void> => {
        setSettings((prev) => ({ ...prev, app_tone: tone }));
        applyAppTone(tone);
        await updateAndSyncSetting(user?.id || '', 'app_tone', tone);
    };

    const updateVolume = async (volume: number): Promise<void> => {
        const clipped = Math.max(0, Math.min(100, volume));
        setSettings((prev) => ({ ...prev, volume: clipped }));
        await updateAndSyncSetting(user?.id || '', 'volume', clipped);
    };

    const updateHomeSpotlightSource = async (source: HomeSpotlightSource): Promise<void> => {
        setSettings((prev) => ({ ...prev, home_spotlight_source: source }));
        await updateAndSyncSetting(user?.id || '', 'home_spotlight_source', source);
    };

    const updateHomePreviewDensity = async (density: HomePreviewDensity): Promise<void> => {
        setSettings((prev) => ({ ...prev, home_preview_density: density }));
        await updateAndSyncSetting(user?.id || '', 'home_preview_density', density);
    };

    const updateCatalogDefaultListType = async (listType: CatalogDefaultListType): Promise<void> => {
        setSettings((prev) => ({ ...prev, catalog_default_list_type: listType }));
        await updateAndSyncSetting(user?.id || '', 'catalog_default_list_type', listType);
    };

    const updateCatalogDefaultSort = async (sortField: CatalogDefaultSortField, sortType: CatalogDefaultSortType): Promise<void> => {
        setSettings((prev) => ({
            ...prev,
            catalog_default_sort_field: sortField,
            catalog_default_sort_type: sortType,
        }));
        await Promise.all([
            updateAndSyncSetting(user?.id || '', 'catalog_default_sort_field', sortField),
            updateAndSyncSetting(user?.id || '', 'catalog_default_sort_type', sortType),
        ]);
    };

    const updateCatalogDefaultCountry = async (country: string): Promise<void> => {
        setSettings((prev) => ({ ...prev, catalog_default_country: country }));
        await updateAndSyncSetting(user?.id || '', 'catalog_default_country', country);
    };

    const updateCatalogDefaultCategory = async (category: string): Promise<void> => {
        setSettings((prev) => ({ ...prev, catalog_default_category: category }));
        await updateAndSyncSetting(user?.id || '', 'catalog_default_category', category);
    };

    const resetSettings = async (): Promise<void> => {
        const nextDefaults = getDefaultUserSettings();
        setSettings(nextDefaults);
        setLocalUserSettings(nextDefaults);
        applyTheme(nextDefaults.theme);
        applyAppTone(nextDefaults.app_tone);

        if (user?.id) {
            await Promise.allSettled([
                updateAndSyncSetting(user.id, 'quality', nextDefaults.quality),
                updateAndSyncSetting(user.id, 'language', nextDefaults.language),
                updateAndSyncSetting(user.id, 'subtitle_lang', nextDefaults.subtitle_lang),
                updateAndSyncSetting(user.id, 'autoplay', nextDefaults.autoplay),
                updateAndSyncSetting(user.id, 'resume_behavior', nextDefaults.resume_behavior),
                updateAndSyncSetting(user.id, 'autoplay_countdown_seconds', nextDefaults.autoplay_countdown_seconds),
                updateAndSyncSetting(user.id, 'theme', nextDefaults.theme),
                updateAndSyncSetting(user.id, 'app_tone', nextDefaults.app_tone),
                updateAndSyncSetting(user.id, 'volume', nextDefaults.volume),
                updateAndSyncSetting(user.id, 'home_spotlight_source', nextDefaults.home_spotlight_source),
                updateAndSyncSetting(user.id, 'home_preview_density', nextDefaults.home_preview_density),
                updateAndSyncSetting(user.id, 'catalog_default_list_type', nextDefaults.catalog_default_list_type),
                updateAndSyncSetting(user.id, 'catalog_default_sort_field', nextDefaults.catalog_default_sort_field),
                updateAndSyncSetting(user.id, 'catalog_default_sort_type', nextDefaults.catalog_default_sort_type),
                updateAndSyncSetting(user.id, 'catalog_default_country', nextDefaults.catalog_default_country),
                updateAndSyncSetting(user.id, 'catalog_default_category', nextDefaults.catalog_default_category),
            ]);
        }
    };

    const value: SettingsContextType = {
        settings,
        updateQuality,
        updateLanguage,
        updateSubtitleLang,
        updateAutoplay,
        updateResumeBehavior,
        updateAutoplayCountdownSeconds,
        updateTheme,
        updateAppTone,
        updateVolume,
        updateHomeSpotlightSource,
        updateHomePreviewDensity,
        updateCatalogDefaultListType,
        updateCatalogDefaultSort,
        updateCatalogDefaultCountry,
        updateCatalogDefaultCategory,
        resetSettings,
        loading,
    };

    return (
        <SettingsContext.Provider value={value}>
            {children}
        </SettingsContext.Provider>
    );
};

/**
 * Hook to access user settings anywhere in the app
 */
export const useSettings = (): SettingsContextType => {
    const context = useContext(SettingsContext);
    if (context === undefined) {
        throw new Error('useSettings must be used within a SettingsProvider');
    }
    return context;
};
