import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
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
  controlsVisible: boolean;
  isDesktopPlayerExpanded: boolean;
  /** Chỉ truyền khi header của trang bị ẩn, để luôn còn đường quay lại phim. */
  backHref?: string;
  movieTitle: string;
  episodeName: string;
  metaHint: string;
  autoplayCountdown: number;
  /** Video đã phát hết: vẫn cho bấm "Tập sau" khi autoplay tắt hoặc đã huỷ đếm ngược. */
  isPlaybackEnded?: boolean;
  nextEpisodeLabel: string;
  onNextEpisode?: () => void;
  isPlaying: boolean;
  playbackTime: number;
  playbackDuration: number;
  playbackDurationLabel: string;
  progressTrackStyle: CSSProperties;
  sidebarOpen: boolean;
  isFullscreen: boolean;
  isLightsOff: boolean;
  isTheaterMode: boolean;
  onSeekBy: (deltaSeconds: number) => void;
  onTogglePlayPause: () => void;
  onSeekChange: (value: number) => void;
  onBeginSliderSeek: () => void;
  onFinishSliderSeek: () => void;
  onToggleSidebar: () => void;
  onToggleFullscreen: () => void;
  onToggleLightsOff: () => void;
  onToggleTheaterMode: () => void;
}

export function DesktopPlayerOverlay({
  controlsVisible,
  isDesktopPlayerExpanded,
  backHref,
  movieTitle,
  episodeName,
  metaHint,
  autoplayCountdown,
  isPlaybackEnded = false,
  nextEpisodeLabel,
  onNextEpisode,
  isPlaying,
  playbackTime,
  playbackDuration,
  playbackDurationLabel,
  progressTrackStyle,
  sidebarOpen,
  isFullscreen,
  isLightsOff,
  isTheaterMode,
  onSeekBy,
  onTogglePlayPause,
  onSeekChange,
  onBeginSliderSeek,
  onFinishSliderSeek,
  onToggleSidebar,
  onToggleFullscreen,
  onToggleLightsOff,
  onToggleTheaterMode,
}: DesktopPlayerOverlayProps) {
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
              {backHref && (
                <Link
                  to={backHref}
                  className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
                  aria-label="Quay lại phim"
                >
                  <span>Quay lại</span>
                </Link>
              )}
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

      <div className={`cp-player-desktop-overlay-modern__bottom ${isDesktopPlayerExpanded ? "cp-player-desktop-overlay-modern__bottom--expanded" : ""}`} data-player-control="true">
        <div className="cp-player-desktop-progress-footer">
          {(autoplayCountdown > 0 || isPlaybackEnded) && nextEpisodeLabel && onNextEpisode && (
            <div className="cp-player-next-episode-row cp-player-next-episode-row--desktop">
              <button
                type="button"
                onClick={onNextEpisode}
                className={`cp-player-next-episode-button ${autoplayCountdown > 0 ? "is-counting" : ""} pointer-events-auto`}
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
      </div>
    </div>
  );
}
