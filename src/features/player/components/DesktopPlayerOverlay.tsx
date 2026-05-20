import type { CSSProperties } from "react";
import { formatDuration } from "../../../domain/playback/time";
import { formatEpisodeLabel } from "../../../services/text";
import {
  IconFullscreen,
  IconLightsOff,
  IconMore,
  IconPause,
  IconPlay,
  IconSeekBack,
  IconSeekForward,
} from "./PlayerIcons";

interface DesktopPlayerOverlayProps {
  isEmbed?: boolean;
  controlsVisible: boolean;
  isDesktopPlayerExpanded: boolean;
  movieTitle: string;
  episodeName: string;
  metaHint: string;
  autoplayCountdown: number;
  nextEpisodeLabel: string;
  onNextEpisode?: () => void;
  isPlaying: boolean;
  playbackTime: number;
  playbackDuration: number;
  playbackDurationLabel: string;
  progressTrackStyle: CSSProperties;
  showEmbedResumeHint: boolean;
  rememberedEmbedResumeTime: number;
  embedResumeMessage: string;
  sidebarOpen: boolean;
  isFullscreen: boolean;
  isLightsOff: boolean;
  isTheaterMode: boolean;
  onSeekBy: (deltaSeconds: number) => void;
  onTogglePlayPause: () => void;
  onSeekChange: (value: number) => void;
  onBeginSliderSeek: () => void;
  onFinishSliderSeek: () => void;
  onSetEmbedResumeMessage: (message: string) => void;
  onDismissEmbedResumeHint: () => void;
  onToggleSidebar: () => void;
  onToggleFullscreen: () => void;
  onToggleLightsOff: () => void;
  onToggleTheaterMode: () => void;
}

export function DesktopPlayerOverlay({
  isEmbed = false,
  controlsVisible,
  isDesktopPlayerExpanded,
  movieTitle,
  episodeName,
  metaHint,
  autoplayCountdown,
  nextEpisodeLabel,
  onNextEpisode,
  isPlaying,
  playbackTime,
  playbackDuration,
  playbackDurationLabel,
  progressTrackStyle,
  showEmbedResumeHint,
  rememberedEmbedResumeTime,
  embedResumeMessage,
  sidebarOpen,
  isFullscreen,
  isLightsOff,
  isTheaterMode,
  onSeekBy,
  onTogglePlayPause,
  onSeekChange,
  onBeginSliderSeek,
  onFinishSliderSeek,
  onSetEmbedResumeMessage,
  onDismissEmbedResumeHint,
  onToggleSidebar,
  onToggleFullscreen,
  onToggleLightsOff,
  onToggleTheaterMode,
}: DesktopPlayerOverlayProps) {
  const copyResumeTimestamp = () => {
    const timestamp = formatDuration(rememberedEmbedResumeTime);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(timestamp)
        .then(() => onSetEmbedResumeMessage(`Đã sao chép mốc ${timestamp}. Bạn có thể dán hoặc đối chiếu để tua tay trong player nhúng.`))
        .catch(() => onSetEmbedResumeMessage(`Mốc xem lại: ${timestamp}. Hãy tua tay tới mốc này trong player nhúng.`));
      return;
    }
    onSetEmbedResumeMessage(`Mốc xem lại: ${timestamp}. Hãy tua tay tới mốc này trong player nhúng.`);
  };

  return (
    <div className={`cp-player-desktop-overlay-modern pointer-events-none absolute inset-0 z-10 ${controlsVisible ? "is-visible" : "is-hidden"}`}>
      <div className="cp-player-desktop-overlay-modern__top" data-player-control="true">
        <div className={`cp-player-desktop-meta-strip ${isDesktopPlayerExpanded ? "cp-player-desktop-meta-strip--expanded" : ""}`}>
          <div className="cp-player-desktop-meta-cluster">
            <span className="cp-player-desktop-meta-pill__title">{movieTitle}</span>
            <span className="cp-player-desktop-meta-pill__hint cp-player-desktop-meta-pill__hint--strong">{formatEpisodeLabel(episodeName)}</span>
            {metaHint && <span className="cp-player-desktop-meta-pill__hint">{metaHint}</span>}
            {autoplayCountdown > 0 && nextEpisodeLabel && (
              <span className="cp-player-desktop-meta-pill__hint">Tiếp theo sau {autoplayCountdown}s: {nextEpisodeLabel}</span>
            )}
          </div>
          <div className="cp-player-desktop-control-dock">
            <div className="cp-player-mobile-actions cp-player-mobile-actions--desktop">
              <button
                type="button"
                onClick={onToggleSidebar}
                className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
                aria-label={sidebarOpen ? "Ẩn danh sách tập" : "Danh sách tập"}
              >
                <IconMore className="cp-player-svg-icon cp-player-svg-icon--md" />
                <span>{sidebarOpen ? "Ẩn tập" : "Tập"}</span>
              </button>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
                aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              >
                <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--md" />
                <span>{isFullscreen ? "Thoát" : "Full"}</span>
              </button>
              <button
                type="button"
                onClick={onToggleLightsOff}
                className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
                aria-label={isLightsOff ? "Bật giao diện lại" : "Tắt đèn"}
              >
                <IconLightsOff className="cp-player-svg-icon cp-player-svg-icon--md" />
                <span>{isLightsOff ? "Bật" : "Đèn"}</span>
              </button>
              {!isLightsOff && (
                <button
                  type="button"
                  onClick={onToggleTheaterMode}
                  className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
                  aria-label={isTheaterMode ? "Thu nhỏ player" : "Mở rộng player"}
                >
                  <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--md" />
                  <span>{isTheaterMode ? "Thu" : "Rộng"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {!isEmbed && (
        <div className="cp-player-mobile-center-controls cp-player-mobile-center-controls--desktop" data-player-control="true">
          <button type="button" onClick={() => onSeekBy(-10)} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button pointer-events-auto" aria-label="Tua lùi 10 giây">
            <span className="cp-player-mobile-play__icon" aria-hidden="true">
              <IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--lg" />
            </span>
          </button>
          <button type="button" onClick={onTogglePlayPause} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button cp-player-mobile-center-button-primary pointer-events-auto" aria-label={isPlaying ? "Tạm dừng" : "Phát"}>
            <span className="cp-player-mobile-play__icon" aria-hidden="true">
              {isPlaying ? <IconPause className="cp-player-svg-icon cp-player-svg-icon--xl" /> : <IconPlay className="cp-player-svg-icon cp-player-svg-icon--fill cp-player-svg-icon--xl" />}
            </span>
          </button>
          <button type="button" onClick={() => onSeekBy(10)} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button pointer-events-auto" aria-label="Tua tới 10 giây">
            <span className="cp-player-mobile-play__icon" aria-hidden="true">
              <IconSeekForward className="cp-player-svg-icon cp-player-svg-icon--lg" />
            </span>
          </button>
        </div>
      )}

      <div className={`cp-player-desktop-overlay-modern__bottom ${isDesktopPlayerExpanded ? "cp-player-desktop-overlay-modern__bottom--expanded" : ""}`} data-player-control="true">
        {showEmbedResumeHint && (
          <div className="cp-player-desktop-inline-note cp-player-desktop-resume-cluster pointer-events-auto">
            <div className="cp-player-desktop-inline-note__row">
              <span className="cp-player-desktop-inline-note__eyebrow">Mốc xem lại</span>
              <span className="cp-player-desktop-inline-note__stamp">{formatDuration(rememberedEmbedResumeTime)}</span>
            </div>
            <div className="cp-player-desktop-inline-note__actions">
              <button
                type="button"
                onClick={copyResumeTimestamp}
                className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
              >
                Sao chép mốc
              </button>
              <button
                type="button"
                onClick={onDismissEmbedResumeHint}
                className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
              >
                Ẩn
              </button>
            </div>
            {embedResumeMessage && <p className="mt-1 text-[11px] text-amber-50/85">{embedResumeMessage}</p>}
          </div>
        )}

        {isEmbed && (
          <div className="cp-player-desktop-embed-note">
            <p className="cp-player-desktop-embed-note__title">{formatEpisodeLabel(episodeName)}</p>
            <p className="cp-player-desktop-embed-note__body">
              {showEmbedResumeHint ? "Nguồn embed phát cơ bản. Mốc xem lại nằm ở cụm riêng." : "Nguồn embed phát cơ bản trong app."}
            </p>
          </div>
        )}

        {!isEmbed && (
          <div className="cp-player-desktop-progress-footer">
            {nextEpisodeLabel && onNextEpisode && (
              <div className="cp-player-next-episode-row cp-player-next-episode-row--desktop">
                <button
                  type="button"
                  onClick={onNextEpisode}
                  className={`cp-player-next-episode-button pointer-events-auto ${autoplayCountdown > 0 ? "is-counting" : ""}`}
                  aria-label={`Chuyển sang ${nextEpisodeLabel}`}
                >
                  <span>{autoplayCountdown > 0 ? `Tập sau · ${autoplayCountdown}s` : "Tập sau"}</span>
                  <strong>{nextEpisodeLabel}</strong>
                </button>
              </div>
            )}
            <div className="cp-player-mobile-time-row cp-player-mobile-time-row--desktop">
              <span className="cp-player-mobile-time cp-player-mobile-time__current">{formatDuration(playbackTime)}</span>
              <span className="cp-player-mobile-time cp-player-mobile-time__duration">{playbackDurationLabel}</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(playbackDuration, 0)}
              step="0.1"
              value={Math.min(playbackTime, playbackDuration || playbackTime)}
              onChange={(event) => onSeekChange(Number(event.target.value))}
              onMouseDown={onBeginSliderSeek}
              onMouseUp={onFinishSliderSeek}
              onTouchStart={onBeginSliderSeek}
              onTouchEnd={onFinishSliderSeek}
              className={`cp-player-progress cp-player-progress-desktop-modern ${isDesktopPlayerExpanded ? "cp-player-progress-desktop-modern--expanded" : ""} pointer-events-auto`}
              style={progressTrackStyle}
              data-player-control="true"
              aria-label="Thanh tua video"
            />
          </div>
        )}
      </div>
    </div>
  );
}
