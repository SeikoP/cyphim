/**
 * SettingsPanel
 * UI component for managing user preferences
 * Can be used in a modal, sidebar, or dedicated settings page
 */

import React from 'react';
import { useSettings } from '../contexts/SettingsContext';
import { AutoplayCountdownSeconds, ResumeBehavior, VideoQuality } from '../types/movie';

const QUALITY_OPTIONS: VideoQuality[] = [
  'auto',
  '360p',
  '480p',
  '720p',
  '1080p',
  '2160p',
];

const RESUME_OPTIONS: Array<{ value: ResumeBehavior; label: string; desc: string }> = [
  { value: 'auto', label: 'Tiếp tục từ mốc cũ', desc: 'Tự mở lại từ tiến độ đã lưu nếu có.' },
  { value: 'restart', label: 'Luôn phát từ đầu', desc: 'Bỏ qua mốc xem cũ khi mở một tập.' },
];

const AUTOPLAY_COUNTDOWN_OPTIONS: Array<{ value: AutoplayCountdownSeconds; label: string }> = [
  { value: 5, label: '5 giây' },
  { value: 10, label: '10 giây' },
  { value: 15, label: '15 giây' },
];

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
    updateAutoplay,
    updateResumeBehavior,
    updateAutoplayCountdownSeconds,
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

  const handleAutoplayChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const enabled = e.target.checked;
    await updateAutoplay(enabled);
    onChange?.('autoplay', enabled);
  };

  const handleVolumeChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const volume = parseInt(e.target.value, 10);
    await updateVolume(volume);
    onChange?.('volume', volume);
  };

  const handleResumeBehaviorChange = async (behavior: ResumeBehavior) => {
    await updateResumeBehavior(behavior);
    onChange?.('resume_behavior', behavior);
  };

  const handleAutoplayCountdownChange = async (seconds: AutoplayCountdownSeconds) => {
    await updateAutoplayCountdownSeconds(seconds);
    onChange?.('autoplay_countdown_seconds', seconds);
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
      <div className="cp-reveal rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Khởi chạy phát lại</p>
        <div className="mt-3 space-y-4">
          <div className="space-y-2">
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
              Chọn chất lượng mặc định khi phát video.
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="resume-behavior-select" className="block text-sm font-medium text-slate-200">
              Hành vi mở lại
            </label>
            <select
              id="resume-behavior-select"
              value={settings.resume_behavior}
              onChange={(e) => handleResumeBehaviorChange(e.target.value as ResumeBehavior)}
              className="cp-select"
            >
              {RESUME_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-400">
              {RESUME_OPTIONS.find((option) => option.value === settings.resume_behavior)?.desc}
            </p>
          </div>
        </div>
      </div>

      <div className="cp-reveal rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4" style={{ animationDelay: '70ms' }}>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Tự động phát</p>
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <div>
            <label htmlFor="autoplay-toggle" className="text-sm font-medium text-slate-100">
              Phát tập tiếp theo tự động
            </label>
            <p className="mt-1 text-xs text-slate-400">
              Tự động chuyển tập khi đang xem theo server video trực tiếp.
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
        <div className="mt-4 space-y-2">
          <label htmlFor="autoplay-countdown-select" className="block text-sm font-medium text-slate-200">
            Thời gian đếm trước khi tự chuyển tập
          </label>
          <select
            id="autoplay-countdown-select"
            value={settings.autoplay_countdown_seconds}
            onChange={(e) => handleAutoplayCountdownChange(Number(e.target.value) as AutoplayCountdownSeconds)}
            className="cp-select"
          >
            {AUTOPLAY_COUNTDOWN_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="cp-reveal rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4" style={{ animationDelay: '105ms' }}>
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Thiết bị hiện tại</p>
        <div className="mt-3 space-y-2">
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
          {compact && (
            <p className="text-xs text-slate-400">
              Thiết lập này cũng được dùng làm mốc âm lượng khởi đầu cho player trên thiết bị đang dùng.
            </p>
          )}
        </div>
      </div>

      <button
        onClick={handleReset}
        className="cp-reveal cp-btn cp-btn-ghost w-full"
        style={{ animationDelay: '140ms' }}
      >
        Khôi phục mặc định
      </button>
    </div>
  );
};
