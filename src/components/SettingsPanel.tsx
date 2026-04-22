/**
 * SettingsPanel
 * UI component for managing user preferences
 * Can be used in a modal, sidebar, or dedicated settings page
 */

import React from 'react';
import { useSettings } from '../contexts/SettingsContext';
import { Theme, VideoQuality } from '../types/movie';

const QUALITY_OPTIONS: VideoQuality[] = [
  'auto',
  '360p',
  '480p',
  '720p',
  '1080p',
  '2160p',
];

const LANGUAGE_OPTIONS = [
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: 'Tiếng Nhật' },
  { code: 'zh', label: 'Tiếng Trung' },
];

const SUBTITLE_OPTIONS = [
  { code: 'off', label: 'Không' },
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: 'Tiếng Nhật' },
  { code: 'zh', label: 'Tiếng Trung' },
];

const THEME_OPTIONS: Theme[] = ['auto', 'light', 'dark'];
const THEME_LABELS: Record<Theme, string> = {
  auto: 'Tự động',
  light: 'Sáng',
  dark: 'Tối',
};

interface SettingsPanelProps {
  /** Optional CSS classes for the panel container */
  className?: string;
  /** Show only basic settings or all settings */
  compact?: boolean;
  /** Callback when settings change (for analytics/logging) */
  onChange?: (key: string, value: unknown) => void;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  className = '',
  compact = false,
  onChange,
}) => {
  const {
    settings,
    updateQuality,
    updateLanguage,
    updateSubtitleLang,
    updateAutoplay,
    updateTheme,
    updateVolume,
    resetSettings,
    loading,
  } = useSettings();

  if (loading) {
    return (
      <div className={`cp-panel p-6 text-center text-slate-400 ${className}`}>
        <p>Đang tải cài đặt...</p>
      </div>
    );
  }

  const handleQualityChange = async (quality: VideoQuality) => {
    await updateQuality(quality);
    onChange?.('quality', quality);
  };

  const handleLanguageChange = async (lang: string) => {
    await updateLanguage(lang);
    onChange?.('language', lang);
  };

  const handleSubtitleChange = async (lang: string) => {
    await updateSubtitleLang(lang);
    onChange?.('subtitle_lang', lang);
  };

  const handleAutoplayChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const enabled = e.target.checked;
    await updateAutoplay(enabled);
    onChange?.('autoplay', enabled);
  };

  const handleThemeChange = async (theme: Theme) => {
    await updateTheme(theme);
    onChange?.('theme', theme);
  };

  const handleVolumeChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const volume = parseInt(e.target.value, 10);
    await updateVolume(volume);
    onChange?.('volume', volume);
  };

  const handleReset = async () => {
    if (
      window.confirm(
        'Bạn chắc chắn muốn khôi phục tất cả cài đặt về mặc định?'
      )
    ) {
      await resetSettings();
      onChange?.('reset', true);
    }
  };

  return (
    <div
      className={`cp-panel space-y-5 p-4 text-white sm:p-5 ${className}`}
    >
      {/* Quality Setting */}
      <div className="cp-reveal space-y-2">
        <label htmlFor="quality-select" className="block text-sm font-medium text-slate-200">
          Chất lượng video
        </label>
        <select
          id="quality-select"
          value={settings.quality}
          onChange={(e) => handleQualityChange(e.target.value as VideoQuality)}
          className="cp-select"
        >
          {QUALITY_OPTIONS.map((q) => (
            <option key={q} value={q}>
              {q === 'auto' ? 'Tự động' : q}
            </option>
          ))}
        </select>
        <p className="text-xs text-slate-400">
          Chọn chất lượng mặc định khi phát video
        </p>
      </div>

      {/* Subtitle Setting */}
      <div className="cp-reveal space-y-2" style={{ animationDelay: '35ms' }}>
        <label htmlFor="subtitle-select" className="block text-sm font-medium text-slate-200">
          Phụ đề
        </label>
        <select
          id="subtitle-select"
          value={settings.subtitle_lang}
          onChange={(e) => handleSubtitleChange(e.target.value)}
          className="cp-select"
        >
          {SUBTITLE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Language Setting */}
      <div className="cp-reveal space-y-2" style={{ animationDelay: '70ms' }}>
        <label htmlFor="language-select" className="block text-sm font-medium text-slate-200">
          Ngôn ngữ
        </label>
        <select
          id="language-select"
          value={settings.language}
          onChange={(e) => handleLanguageChange(e.target.value)}
          className="cp-select"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {/* Autoplay Setting */}
      <div className="cp-reveal flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2" style={{ animationDelay: '105ms' }}>
        <div>
          <label htmlFor="autoplay-toggle" className="text-sm font-medium text-slate-100">
            Phát video tiếp theo tự động
          </label>
          <p className="mt-1 text-xs text-slate-400">
            Tự động phát episode tiếp theo sau 15 giây
          </p>
        </div>
        <input
          id="autoplay-toggle"
          type="checkbox"
          checked={settings.autoplay}
          onChange={handleAutoplayChange}
          className="h-5 w-5 cursor-pointer accent-emerald-400"
        />
      </div>

      {/* Volume Setting */}
      {!compact && (
        <div className="cp-reveal space-y-2" style={{ animationDelay: '140ms' }}>
          <div className="flex justify-between items-center">
            <label htmlFor="volume-slider" className="text-sm font-medium text-slate-200">
              Âm lượng mặc định
            </label>
            <span className="cp-chip">{settings.volume}%</span>
          </div>
          <input
            id="volume-slider"
            type="range"
            min="0"
            max="100"
            value={settings.volume}
            onChange={handleVolumeChange}
            className="cp-range"
          />
        </div>
      )}

      {/* Theme Setting */}
      {!compact && (
        <div className="cp-reveal space-y-2" style={{ animationDelay: '175ms' }}>
          <label htmlFor="theme-select" className="block text-sm font-medium text-slate-200">
            Giao diện
          </label>
          <select
            id="theme-select"
            value={settings.theme}
            onChange={(e) => handleThemeChange(e.target.value as Theme)}
            className="cp-select"
          >
            {THEME_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {THEME_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Reset Button */}
      {!compact && (
        <button
          onClick={handleReset}
          className="cp-reveal cp-btn cp-btn-ghost w-full"
          style={{ animationDelay: '210ms' }}
        >
          Khôi phục mặc định
        </button>
      )}
    </div>
  );
};
