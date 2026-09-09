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
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('resume_behavior', 'auto');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('autoplay_countdown_seconds', 5);
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('theme', 'dark');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('app_tone', 'ember');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('volume', 100);
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('home_spotlight_source', 'continue');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('home_preview_density', 'comfortable');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('catalog_default_list_type', 'phim-moi-cap-nhat');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('catalog_default_sort_field', 'modified.time');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('catalog_default_sort_type', 'desc');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('catalog_default_country', '');
      expect(DEFAULT_USER_SETTINGS).toHaveProperty('catalog_default_category', '');
    });
  });

  describe('getLocalUserSettings', () => {
    it('should return default settings when localStorage is empty', () => {
      const settings = getLocalUserSettings();
      expect(settings).toEqual(DEFAULT_USER_SETTINGS);
    });

    it('should return stored settings from localStorage', () => {
      const customSettings = {
        ...DEFAULT_USER_SETTINGS,
        quality: '720p' as const,
        language: 'en',
        subtitle_lang: 'off',
        autoplay: false,
        resume_behavior: 'restart' as const,
        autoplay_countdown_seconds: 5 as const,
        theme: 'dark' as const,
        app_tone: 'gold' as const,
        volume: 80,
        home_spotlight_source: 'favorites' as const,
        home_preview_density: 'compact' as const,
        catalog_default_list_type: 'phim-bo' as const,
        catalog_default_sort_field: '_id' as const,
        catalog_default_sort_type: 'asc' as const,
        catalog_default_country: 'trung-quoc',
        catalog_default_category: 'hanh-dong',
      };

      localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), JSON.stringify(customSettings));
      const settings = getLocalUserSettings();

      expect(settings.quality).toBe('720p');
      expect(settings.language).toBe('en');
      expect(settings.subtitle_lang).toBe('off');
      expect(settings.autoplay).toBe(false);
      expect(settings.resume_behavior).toBe('restart');
      expect(settings.autoplay_countdown_seconds).toBe(5);
      expect(settings.theme).toBe('dark');
      expect(settings.app_tone).toBe('gold');
      expect(settings.volume).toBe(80);
      expect(settings.home_spotlight_source).toBe('favorites');
      expect(settings.home_preview_density).toBe('compact');
      expect(settings.catalog_default_list_type).toBe('phim-bo');
      expect(settings.catalog_default_sort_field).toBe('_id');
      expect(settings.catalog_default_sort_type).toBe('asc');
      expect(settings.catalog_default_country).toBe('trung-quoc');
      expect(settings.catalog_default_category).toBe('hanh-dong');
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
        ...DEFAULT_USER_SETTINGS,
        quality: '480p' as const,
        language: 'ja',
        subtitle_lang: 'en',
        autoplay: true,
        resume_behavior: 'restart' as const,
        autoplay_countdown_seconds: 10 as const,
        theme: 'dark' as const,
        app_tone: 'ocean' as const,
        volume: 75,
        home_spotlight_source: 'favorites' as const,
        home_preview_density: 'compact' as const,
        catalog_default_list_type: 'phim-le' as const,
        catalog_default_sort_field: '_id' as const,
        catalog_default_sort_type: 'desc' as const,
        catalog_default_country: 'han-quoc',
        catalog_default_category: 'tinh-cam',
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
        ...DEFAULT_USER_SETTINGS,
        quality: '480p' as const,
        volume: 80,
      };

      const cloud = {
        ...DEFAULT_USER_SETTINGS,
        quality: '1080p' as const,
        language: 'en',
        subtitle_lang: 'en',
        autoplay: false,
        resume_behavior: 'restart' as const,
        autoplay_countdown_seconds: 5 as const,
        app_tone: 'jade' as const,
        volume: 100,
        home_spotlight_source: 'favorites' as const,
        home_preview_density: 'compact' as const,
        catalog_default_list_type: 'phim-bo' as const,
        catalog_default_sort_field: '_id' as const,
        catalog_default_sort_type: 'asc' as const,
        catalog_default_country: 'trung-quoc',
        catalog_default_category: 'hanh-dong',
      };

      const merged = mergeUserSettings(local, cloud);

      expect(merged).toEqual(cloud);
    });

    it('should preserve local settings when cloud has partial data', () => {
      const local = {
        ...DEFAULT_USER_SETTINGS,
        quality: '480p' as const,
        volume: 80,
      };

      const cloud = {
        ...DEFAULT_USER_SETTINGS,
        quality: '1080p' as const,
        language: 'en',
        subtitle_lang: 'en',
        autoplay: false,
        resume_behavior: 'restart' as const,
        autoplay_countdown_seconds: 5 as const,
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
        ...DEFAULT_USER_SETTINGS,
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

  describe('Personalization And Playback Defaults', () => {
    it('should preserve supported cinematic app tones', () => {
      ['violet', 'wine', 'mono'].forEach((appTone) => {
        localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), JSON.stringify({
          ...DEFAULT_USER_SETTINGS,
          app_tone: appTone,
        }));

        expect(getLocalUserSettings().app_tone).toBe(appTone);
      });
    });

    it('should update catalog default preferences and home personalization', () => {
      updateLocalUserSetting('home_spotlight_source', 'favorites');
      updateLocalUserSetting('app_tone', 'ocean');
      updateLocalUserSetting('home_preview_density', 'compact');
      updateLocalUserSetting('catalog_default_list_type', 'phim-bo');
      updateLocalUserSetting('catalog_default_sort_field', '_id');
      updateLocalUserSetting('catalog_default_sort_type', 'asc');
      updateLocalUserSetting('catalog_default_country', 'han-quoc');
      updateLocalUserSetting('catalog_default_category', 'co-trang');

      const settings = getLocalUserSettings();
      expect(settings.app_tone).toBe('ocean');
      expect(settings.home_spotlight_source).toBe('favorites');
      expect(settings.home_preview_density).toBe('compact');
      expect(settings.catalog_default_list_type).toBe('phim-bo');
      expect(settings.catalog_default_sort_field).toBe('_id');
      expect(settings.catalog_default_sort_type).toBe('asc');
      expect(settings.catalog_default_country).toBe('han-quoc');
      expect(settings.catalog_default_category).toBe('co-trang');
    });

    it('should normalize invalid new settings back to defaults', () => {
      localStorage.setItem(getScopedStorageKey(SETTINGS_STORAGE_KEY), JSON.stringify({
        ...DEFAULT_USER_SETTINGS,
        resume_behavior: 'later',
        autoplay_countdown_seconds: 8,
        app_tone: 'neon',
        home_spotlight_source: 'trending',
        home_preview_density: 'dense',
        catalog_default_list_type: 'unknown',
        catalog_default_sort_field: 'name',
        catalog_default_sort_type: 'up',
        catalog_default_country: 123,
        catalog_default_category: null,
      }));

      const settings = getLocalUserSettings();
      expect(settings.resume_behavior).toBe('auto');
      expect(settings.autoplay_countdown_seconds).toBe(5);
      expect(settings.app_tone).toBe('ember');
      expect(settings.home_spotlight_source).toBe('continue');
      expect(settings.home_preview_density).toBe('comfortable');
      expect(settings.catalog_default_list_type).toBe('phim-moi-cap-nhat');
      expect(settings.catalog_default_sort_field).toBe('modified.time');
      expect(settings.catalog_default_sort_type).toBe('desc');
      expect(settings.catalog_default_country).toBe('');
      expect(settings.catalog_default_category).toBe('');
    });
  });
});
