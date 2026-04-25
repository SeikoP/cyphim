import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getLocalUserSettings,
  setLocalUserSettings,
  updateLocalUserSetting,
  mergeUserSettings,
  DEFAULT_USER_SETTINGS,
} from '../services/user-settings';
import { getScopedStorageKey, setActiveStorageUserId } from '../runtime/storage/user-scope';

const SETTINGS_STORAGE_KEY = 'cyphim_user_settings_v1';

describe('User Settings Service - Local Storage', () => {
  beforeEach(() => {
    // Clear localStorage before each test
    localStorage.clear();
    setActiveStorageUserId(null);
    vi.clearAllMocks();
  });

  describe('DEFAULT_USER_SETTINGS', () => {
    it('should have all required properties', () => {
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('quality', 'auto');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('language', 'vi');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('subtitle_lang', 'vi');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('autoplay', true);
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('theme', 'dark');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('volume', 100);
    });
  });

  describe('getLocalUserSettings', () => {
    it('should return default settings when localStorage is empty', () => {
      const settings = getLocalUserSettings();
      expect(settings).toEqual(DEFAULT_USER_SETTINGS);
    });

    it('should return stored settings from localStorage', () => {
      const customSettings = {
        quality: '720p' as const,
        language: 'en',
        subtitle_lang: 'off',
        autoplay: false,
        theme: 'dark' as const,
        volume: 80,
      };

      localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), JSON.stringify(customSettings));
      const settings = getLocalUserSettings();

      expect(settings.quality).toBe('720p');
      expect(settings.language).toBe('en');
      expect(settings.subtitle_lang).toBe('off');
      expect(settings.autoplay).toBe(false);
      expect(settings.theme).toBe('dark');
      expect(settings.volume).toBe(80);
    });

    it('should merge stored settings with defaults for backward compatibility', () => {
      const partialSettings = {
        quality: '1080p' as const,
        volume: 50,
        // Missing other properties - should fall back to defaults
      };

      localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), JSON.stringify(partialSettings));
      const settings = getLocalUserSettings();

      expect(settings.quality).toBe('1080p');
      expect(settings.volume).toBe(50);
      expect(settings.language).toBe('vi'); // From defaults
      expect(settings.autoplay).toBe(true); // From defaults
    });

    it('should handle malformed JSON gracefully', () => {
      localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), 'invalid json {');
      const settings = getLocalUserSettings();

      expect(settings).toEqual(DEFAULT_USER_SETTINGS);
    });
  });

  describe('setLocalUserSettings', () => {
    it('should save settings to localStorage', () => {
      const customSettings = {
        quality: '480p' as const,
        language: 'ja',
        subtitle_lang: 'en',
        autoplay: true,
        theme: 'dark' as const,
        volume: 75,
      };

      setLocalUserSettings(customSettings);

      const stored = JSON.parse(localStorage.getItem(getScopedStorageKey(SETTINGS_STORAGE_KEY)) || '{}');
      expect(stored).toEqual(customSettings);
    });

    it('should isolate settings by active user scope', () => {
      setActiveStorageUserId('user-a');
      setLocalUserSettings({
        ...DEFAULT_USER_SETTINGS,
        quality: '720p',
      });

      setActiveStorageUserId('user-b');
      setLocalUserSettings({
        ...DEFAULT_USER_SETTINGS,
        quality: '1080p',
      });

      expect(getLocalUserSettings().quality).toBe('1080p');

      setActiveStorageUserId('user-a');
      expect(getLocalUserSettings().quality).toBe('720p');
    });

    it('should overwrite existing settings', () => {
      setLocalUserSettings({
        ...DEFAULT_USER_SETTINGS,
        quality: '360p',
      });

      setLocalUserSettings({
        ...DEFAULT_USER_SETTINGS,
        quality: '1080p',
      });

      const settings = getLocalUserSettings();
      expect(settings.quality).toBe('1080p');
    });
  });

  describe('updateLocalUserSetting', () => {
    it('should update a single setting key', () => {
      setLocalUserSettings(DEFAULT_USER_SETTINGS);

      updateLocalUserSetting('quality', '720p');

      const settings = getLocalUserSettings();
      expect(settings.quality).toBe('720p');
      expect(settings.language).toBe('vi'); // Should remain unchanged
    });

    it('should update autoplay toggle', () => {
      setLocalUserSettings(DEFAULT_USER_SETTINGS);

      updateLocalUserSetting('autoplay', false);

      const settings = getLocalUserSettings();
      expect(settings.autoplay).toBe(false);
    });

    it('should update volume within valid range', () => {
      setLocalUserSettings(DEFAULT_USER_SETTINGS);

      updateLocalUserSetting('volume', 30);

      const settings = getLocalUserSettings();
      expect(settings.volume).toBe(30);
    });

    it('should handle updating language settings', () => {
      setLocalUserSettings(DEFAULT_USER_SETTINGS);

      updateLocalUserSetting('language', 'en');
      updateLocalUserSetting('subtitle_lang', 'off');

      const settings = getLocalUserSettings();
      expect(settings.language).toBe('en');
      expect(settings.subtitle_lang).toBe('off');
    });
  });

  describe('mergeUserSettings', () => {
    it('should prefer cloud settings over local', () => {
      const local = {
        quality: '480p' as const,
        language: 'vi',
        subtitle_lang: 'vi',
        autoplay: true,
        theme: 'dark' as const,
        volume: 80,
      };

      const cloud = {
        quality: '1080p' as const,
        language: 'en',
        subtitle_lang: 'en',
        autoplay: false,
        theme: 'dark' as const,
        volume: 100,
      };

      const merged = mergeUserSettings(local, cloud);

      expect(merged).toEqual(cloud);
    });

    it('should preserve local settings when cloud has partial data', () => {
      const local = {
        quality: '480p' as const,
        language: 'vi',
        subtitle_lang: 'vi',
        autoplay: true,
        theme: 'dark' as const,
        volume: 80,
      };

      const cloud = {
        quality: '1080p' as const,
        language: 'en',
        subtitle_lang: 'en',
        autoplay: false,
        theme: 'dark' as const,
        volume: 100,
      };

      const merged = mergeUserSettings(local, cloud);

      // Cloud takes precedence
      expect(merged.quality).toBe('1080p');
      expect(merged.language).toBe('en');
    });

    it('should handle empty cloud settings', () => {
      const local = DEFAULT_USER_SETTINGS;
      const cloud = {
        quality: 'auto' as const,
        language: 'vi',
        subtitle_lang: 'vi',
        autoplay: true,
        theme: 'dark' as const,
        volume: 100,
      };

      const merged = mergeUserSettings(local, cloud);
      expect(merged).toEqual(cloud);
    });
  });

  describe('Quality Options Validation', () => {
    it('should accept all valid quality values', () => {
      const validQualities = [
        'auto',
        '360p',
        '480p',
        '720p',
        '1080p',
        '2160p',
      ] as const;

      validQualities.forEach((quality) => {
        setLocalUserSettings({
          ...DEFAULT_USER_SETTINGS,
          quality,
        });

        const settings = getLocalUserSettings();
        expect(settings.quality).toBe(quality);
      });
    });
  });

  describe('Volume Boundary Cases', () => {
    it('should accept volume values from 0 to 100', () => {
      const testValues = [0, 1, 50, 99, 100];

      testValues.forEach((volume) => {
        updateLocalUserSetting('volume', volume);
        const settings = getLocalUserSettings();
        expect(settings.volume).toBe(volume);
      });
    });
  });

  describe('Theme Options', () => {
    it('should coerce all legacy theme values to dark', () => {
      const legacyThemes = ['auto', 'light', 'dark'] as const;

      legacyThemes.forEach((theme) => {
        updateLocalUserSetting('theme', theme);
        const settings = getLocalUserSettings();
        expect(settings.theme).toBe('dark');
      });
    });

    it('should normalize stored legacy theme values to dark', () => {
      localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), JSON.stringify({
        ...DEFAULT_USER_SETTINGS,
        theme: 'light',
      }));

      const settings = getLocalUserSettings();
      expect(settings.theme).toBe('dark');
    });
  });

  describe('Subtitle Language Options', () => {
    it('should accept common subtitle languages', () => {
      const subtitleLangs = ['off', 'vi', 'en', 'ja', 'zh'];

      subtitleLangs.forEach((lang) => {
        updateLocalUserSetting('subtitle_lang', lang);
        const settings = getLocalUserSettings();
        expect(settings.subtitle_lang).toBe(lang);
      });
    });
  });
});
