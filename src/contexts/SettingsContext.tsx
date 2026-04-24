/**
 * SettingsContext
 * Provides user preference settings to the entire app
 * Syncs with Supabase cloud automatically
 */

import React, {
    createContext,
    ReactNode,
    useContext,
    useEffect,
    useState,
} from 'react';
import {
    getDefaultUserSettings,
    getLocalUserSettings,
    setLocalUserSettings,
    updateAndSyncSetting,
} from '../services/user-settings';
import {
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
    updateTheme: (theme: Theme) => Promise<void>;
    updateVolume: (volume: number) => Promise<void>;
    resetSettings: () => Promise<void>;
    loading: boolean;
};

const SettingsContext = createContext<SettingsContextType | undefined>(
    undefined
);

function applyTheme(theme: Theme): void {
    const root = document.documentElement;
    const prefersDark = (
        ('__TAURI_INTERNALS__' in window && /android/i.test(navigator.userAgent || ''))
        || window.matchMedia('(prefers-color-scheme: dark)').matches
    );
    const resolvedTheme = theme === 'auto' ? (prefersDark ? 'dark' : 'light') : theme;
    root.setAttribute('data-theme', resolvedTheme);
    root.style.colorScheme = resolvedTheme;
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

    // Load settings from localStorage on mount
    useEffect(() => {
        const localSettings = getLocalUserSettings();
        setSettings(localSettings);
        applyTheme(localSettings.theme);
        setLoading(false);
    }, []);

    // Auto update theme when OS scheme changes and user is in auto mode.
    useEffect(() => {
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const listener = () => {
            if (settings.theme === 'auto') {
                applyTheme('auto');
            }
        };

        if (typeof media.addEventListener === 'function') {
            media.addEventListener('change', listener);
            return () => media.removeEventListener('change', listener);
        }

        media.addListener(listener);
        return () => media.removeListener(listener);
    }, [settings.theme]);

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

    const updateTheme = async (theme: Theme): Promise<void> => {
        setSettings((prev) => ({ ...prev, theme }));
        applyTheme(theme);
        await updateAndSyncSetting(user?.id || '', 'theme', theme);
    };

    const updateVolume = async (volume: number): Promise<void> => {
        const clipped = Math.max(0, Math.min(100, volume));
        setSettings((prev) => ({ ...prev, volume: clipped }));
        await updateAndSyncSetting(user?.id || '', 'volume', clipped);
    };

    const resetSettings = async (): Promise<void> => {
        const nextDefaults = getDefaultUserSettings();
        setSettings(nextDefaults);
        setLocalUserSettings(nextDefaults);
        applyTheme(nextDefaults.theme);

        if (user?.id) {
            await Promise.allSettled([
                updateAndSyncSetting(user.id, 'quality', nextDefaults.quality),
                updateAndSyncSetting(user.id, 'language', nextDefaults.language),
                updateAndSyncSetting(user.id, 'subtitle_lang', nextDefaults.subtitle_lang),
                updateAndSyncSetting(user.id, 'autoplay', nextDefaults.autoplay),
                updateAndSyncSetting(user.id, 'theme', nextDefaults.theme),
                updateAndSyncSetting(user.id, 'volume', nextDefaults.volume),
            ]);
        }
    };

    const value: SettingsContextType = {
        settings,
        updateQuality,
        updateLanguage,
        updateSubtitleLang,
        updateAutoplay,
        updateTheme,
        updateVolume,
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
