import type { CSSProperties } from "react";
import { formatDuration } from "../../../domain/playback/time";
import type { PlayerServer } from "../../../domain/media/playback-sources";
import { formatEpisodeLabel } from "../../../services/text";
import {
  IconAspect,
  IconBack,
  IconFullscreen,
  IconLock,
  IconPause,
  IconPlay,
  IconSeekBack,
  IconSeekForward,
  IconUnlock,
} from "./PlayerIcons";

interface AndroidPlayerOverlayProps {
  controlsVisible: boolean;
  isPlayerLocked: boolean;
  isFullscreen: boolean;
  fullscreenOrientationMode: string;
  androidBackLabel: string;
  movieTitle: string;
  episodeName: string;
  metaHint: string;
  autoplayCountdown: number;
  /** Video đã phát hết: vẫn cho bấm "Tập sau" khi autoplay tắt hoặc đã huỷ đếm ngược. */
  isPlaybackEnded?: boolean;
  nextEpisodeLabel: string;
  onNextEpisode?: () => void;
  availableServers: PlayerServer[];
  currentServer?: PlayerServer;
  showCenterTransport: boolean;
  isPlaying: boolean;
  playbackTime: number;
  playbackDuration: number;
  playbackDurationLabel: string;
  progressTrackStyle: CSSProperties;
  aspectModeLabel: string;
  onBack: () => void;
  onOpenSidebarSheet: () => void;
  onTogglePlayerLock: () => void;
  onToggleAspectMode: () => void;
  onToggleFullscreen: () => void;
  onSeekBy: (seconds: number) => void;
  onTogglePlayPause: () => void;
  onSeekChange: (time: number) => void;
  onBeginSliderSeek: () => void;
  onFinishSliderSeek: () => void;
}

export function AndroidPlayerOverlay({
  controlsVisible,
  isPlayerLocked,
  isFullscreen,
  fullscreenOrientationMode,
  androidBackLabel,
  movieTitle,
  episodeName,
  metaHint,
  autoplayCountdown,
  isPlaybackEnded = false,
  nextEpisodeLabel,
  onNextEpisode,
  availableServers,
  currentServer,
  showCenterTransport,
  isPlaying,
  playbackTime,
  playbackDuration,
  playbackDurationLabel,
  progressTrackStyle,
  aspectModeLabel,
  onBack,
  onOpenSidebarSheet,
  onTogglePlayerLock,
  onToggleAspectMode,
  onToggleFullscreen,
  onSeekBy,
  onTogglePlayPause,
  onSeekChange,
  onBeginSliderSeek,
  onFinishSliderSeek,
}: AndroidPlayerOverlayProps) {
  return (
    <div className={`cp-player-mobile-overlay ${isFullscreen ? "cp-player-mobile-overlay--fullscreen" : "cp-player-mobile-overlay--inline"} pointer-events-none absolute inset-0 z-10 ${(controlsVisible || isPlayerLocked) ? "is-visible" : "is-hidden"}`}>
      {!isPlayerLocked && (
        <>
          <div className={`cp-player-mobile-meta cp-player-mobile-meta--camera-safe ${isFullscreen ? "" : "cp-player-mobile-meta--inline"}`} data-player-control="true">
            <button
              type="button"
              onClick={onBack}
              className="cp-player-mobile-topbutton pointer-events-auto"
              aria-label={androidBackLabel}
            >
              <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                <IconBack className="cp-player-svg-icon cp-player-svg-icon--md" />
              </span>
            </button>
            <div className="cp-player-mobile-meta__copy">
              {/* Ở khung dọc, tên phim và đếm ngược nằm ngay dưới video. */}
              {isFullscreen && (
                <>
                  <span className="cp-player-mobile-meta__hint">{movieTitle}</span>
                  <span className="cp-player-mobile-meta__title">{formatEpisodeLabel(episodeName)}</span>
                  {metaHint && <span className="cp-player-mobile-meta__hint">{metaHint}</span>}
                  {autoplayCountdown > 0 && nextEpisodeLabel && (
                    <span className="cp-player-mobile-meta__hint">Tiếp theo sau {autoplayCountdown}s: {nextEpisodeLabel}</span>
                  )}
                </>
              )}
            </div>
            {isFullscreen ? (
              <div className="cp-player-mobile-topbar-actions">
                {(currentServer || availableServers.length > 0) && (
                  <button
                    type="button"
                    onClick={onOpenSidebarSheet}
                    className="cp-player-mobile-topbutton cp-player-mobile-topbutton--label pointer-events-auto"
                    aria-label="Chọn tập"
                  >
                    <span>Tập</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTogglePlayerLock}
                  className="cp-player-mobile-topbutton pointer-events-auto"
                  aria-label={isPlayerLocked ? "Mở khóa điều khiển" : "Khóa điều khiển"}
                >
                  <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                    {isPlayerLocked ? <IconUnlock className="cp-player-svg-icon cp-player-svg-icon--md" /> : <IconLock className="cp-player-svg-icon cp-player-svg-icon--md" />}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onToggleAspectMode}
                  className="cp-player-mobile-topbutton pointer-events-auto"
                  aria-label={`Đổi tỉ lệ khung hình, hiện tại ${aspectModeLabel}`}
                >
                  <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                    <IconAspect className="cp-player-svg-icon cp-player-svg-icon--md" />
                  </span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="cp-player-mobile-topbutton pointer-events-auto"
                aria-label="Toàn màn hình"
              >
                <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                  <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--md" />
                </span>
              </button>
            )}
          </div>

          {showCenterTransport && (
            <div className="cp-player-mobile-center-controls" data-player-control="true">
              <button type="button" onClick={() => onSeekBy(-10)} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button pointer-events-auto" aria-label="Tua lùi 10 giây">
                <span className="cp-player-mobile-play__icon" aria-hidden="true">
                  <IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--lg" />
                </span>
              </button>
              <button type="button" onClick={onTogglePlayPause} className="cp-player-icon cp-player-icon-primary cp-player-icon-touch cp-player-mobile-center-button cp-player-mobile-center-button-primary pointer-events-auto" aria-label={isPlaying ? "Tạm dừng" : "Phát"}>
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

          <div className={`cp-player-controls-mobile ${isFullscreen ? "cp-player-controls-mobile-fullscreen" : ""}`} data-player-control="true">
            {(autoplayCountdown > 0 || isPlaybackEnded) && nextEpisodeLabel && onNextEpisode && (
              <div className="cp-player-next-episode-row">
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
            <div className="cp-player-mobile-time-row">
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
              onPointerDown={onBeginSliderSeek}
              onPointerUp={onFinishSliderSeek}
              onPointerCancel={onFinishSliderSeek}
              className={`cp-player-progress cp-player-progress-touch ${isFullscreen ? `cp-player-progress-touch-fullscreen cp-player-progress-touch-fullscreen-${fullscreenOrientationMode}` : ""} pointer-events-auto`}
              style={progressTrackStyle}
              data-player-control="true"
              aria-label="Thanh tua video"
            />
          </div>
        </>
      )}

      {isPlayerLocked && (
        <div className={`cp-player-mobile-lockdock ${controlsVisible ? "cp-player-mobile-lockdock--visible" : "cp-player-mobile-lockdock--peek"}`}>
          <button type="button" onClick={onTogglePlayerLock} className="cp-player-mobile-lockchip pointer-events-auto" aria-label="Mở khóa điều khiển">
            <span className="cp-player-mobile-lockchip__icon" aria-hidden="true"><IconUnlock className="cp-player-svg-icon cp-player-svg-icon--sm" /></span>
          </button>
        </div>
      )}
    </div>
  );
}
