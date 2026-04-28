import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useSettings } from "../contexts/SettingsContext";
import { mediaRuntime } from "../runtime";
import { canOpenOfflineItemExternally, getOfflineDownloads, needsOfflineRemuxRedownload, onOfflineDownloadsUpdated } from "../services/offline-downloads";
import { inferOfflineSourceType } from "../services/offline-source";
import { formatEpisodeLabel } from "../services/text";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { usePlaybackRuntime } from "./player-runtime/usePlaybackRuntime";
import { createPlaybackRouteState } from "./player-runtime/utils";

type PlayerKind = "none" | "embed" | "hls" | "media" | "mpegts";

type IconProps = {
  className?: string;
};

function PlayerSvg({ className, children, viewBox = "0 0 24 24" }: IconProps & { children: ReactNode; viewBox?: string }) {
  return (
    <svg className={className} viewBox={viewBox} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function IconPlay({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 6.4v11.2c0 .8.86 1.3 1.56.9l8.2-5.6a1.08 1.08 0 0 0 0-1.8l-8.2-5.6A1.08 1.08 0 0 0 8 6.4Z" />
    </svg>
  );
}

function IconPause({ className }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5.8A1.2 1.2 0 0 1 8.2 4.6h1.6A1.2 1.2 0 0 1 11 5.8v12.4a1.2 1.2 0 0 1-1.2 1.2H8.2A1.2 1.2 0 0 1 7 18.2Z" />
      <path d="M13 5.8a1.2 1.2 0 0 1 1.2-1.2h1.6A1.2 1.2 0 0 1 17 5.8v12.4a1.2 1.2 0 0 1-1.2 1.2h-1.6a1.2 1.2 0 0 1-1.2-1.2Z" />
    </svg>
  );
}

function IconSeekBack({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M10 7 4 12l6 5" /><path d="M20 7l-6 5 6 5" /></PlayerSvg>;
}

function IconSeekForward({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="m14 7 6 5-6 5" /><path d="m4 7 6 5-6 5" /></PlayerSvg>;
}

function IconBack({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="m15 18-6-6 6-6" /></PlayerSvg>;
}

function IconMore({ className }: IconProps) {
  return <PlayerSvg className={className}><circle cx="12" cy="5" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="12" cy="19" r="1.2" /></PlayerSvg>;
}

function IconLock({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="5" y="11" width="14" height="9" rx="2.2" /><path d="M8 11V8.8a4 4 0 1 1 8 0V11" /></PlayerSvg>;
}

function IconUnlock({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="5" y="11" width="14" height="9" rx="2.2" /><path d="M16 11V8.8a4 4 0 0 0-7.8-1.3" /></PlayerSvg>;
}

function IconFullscreen({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M8 4H4v4" /><path d="M16 4h4v4" /><path d="M20 16v4h-4" /><path d="M4 16v4h4" /></PlayerSvg>;
}

function IconFullscreenExit({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M9 9H4V4" /><path d="M15 9h5V4" /><path d="M15 15h5v5" /><path d="M9 15H4v5" /></PlayerSvg>;
}

function IconRotate({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M7 7h10" /><path d="M7 17h10" /><path d="m15 4 2 3-2 3" /><path d="m9 20-2-3 2-3" /></PlayerSvg>;
}

function IconAspect({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="4" y="6" width="16" height="12" rx="2" /><path d="M9 9h6" /><path d="M8 15h8" /></PlayerSvg>;
}

function IconSeekHud({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="m8 8-4 4 4 4" /><path d="M20 8l-4 4 4 4" /><path d="M9 12h6" /></PlayerSvg>;
}

function IconVolume({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M5 10h3l4-4v12l-4-4H5z" /><path d="M16 9a4 4 0 0 1 0 6" /></PlayerSvg>;
}

function IconBrightness({ className }: IconProps) {
  return <PlayerSvg className={className}><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.1" /><path d="M12 19.1v2.1" /><path d="m5.6 5.6 1.5 1.5" /><path d="m16.9 16.9 1.5 1.5" /><path d="M2.8 12h2.1" /><path d="M19.1 12h2.1" /><path d="m5.6 18.4 1.5-1.5" /><path d="m16.9 7.1 1.5-1.5" /></PlayerSvg>;
}

function isVideoPlayerKind(kind: PlayerKind): boolean {
  return kind === "hls" || kind === "media" || kind === "mpegts";
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function PlayerPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, updateVolume } = useSettings();
  const runtimeStatus = useRuntimeStatus();
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState("");
  const [embedResumeHintDismissed, setEmbedResumeHintDismissed] = useState(false);
  const [embedResumeMessage, setEmbedResumeMessage] = useState("");
  const [offlineDownloads, setOfflineDownloads] = useState(() => getOfflineDownloads());
  const routeState = useMemo(() => createPlaybackRouteState(searchParams), [searchParams]);
  const {
    state: {
      playerError,
      resolvedEmbedUrl,
      resolvedM3u8Url,
      resolvedMpegtsUrl,
      resolvedMediaUrl,
      isResolvingSource,
      availableServers,
      resolvedServerName,
      autoplayCountdown,
      nextEpisode,
      playerKind,
      playbackSurface,
      isNativePlayerActive,
      qualityOptions,
      selectedQualityLevel,
      sidebarOpen,
      isTheaterMode,
      isFullscreen,
      fullscreenOrientationMode,
      playerAspectMode,
      controlsVisible,
      isPlayerLocked,
      isPlaying,
      playbackTime,
      playbackDuration,
      brightnessLevel,
      gestureHud,
      seekFlash,
    },
    playerContainerRef,
    videoRef,
    currentServer,
    currentQualityLabel,
    currentSourceLabel,
    progressPercent,
    progressTrackStyle,
    playbackDurationLabel,
    autoplayProgressPercent,
    compactOptionsLabel,
    aspectModeLabel,
    hasCompactOptionsSheet,
    isAndroidCompact,
    actions: {
      togglePlayPause,
      seekBy,
      onToggleFullscreen,
      revealControls,
      hideControls,
      syncPlayerViewport,
      openSidebarSheet,
      closeSidebarSheet,
      handleGesturePointerDown,
      handleGesturePointerMove,
      finishMobileGesture,
      cancelMobileGesture,
      togglePlayerLock,
      enterLandscapeFullscreen,
      toggleFullscreenOrientation,
      toggleAspectMode,
      handleQualityChange,
      onSeekChange,
      beginSliderSeek,
      finishSliderSeek,
      relaunchNativePlayer,
      clearAutoplay,
      onChangeServer,
      jumpToEpisode,
      setIsTheaterMode,
      setSidebarOpen,
    },
  } = usePlaybackRuntime({
    routeState,
    searchParams,
    setSearchParams,
    runtimeStatus,
    settings,
    updateVolume,
  });

  const { movieSlug, episodeName, episodeSlug } = routeState;
  const formattedEpisodeName = formatEpisodeLabel(episodeName);
  const isInlineVideoSurface = playbackSurface === "web" && isVideoPlayerKind(playerKind);
  const isNativeAndroidSurface = playbackSurface === "native" && (playerKind === "hls" || playerKind === "media");
  const isAndroidTapOverlayEnabled = isAndroidCompact && isInlineVideoSurface;
  const showAndroidCenterTransport = isAndroidCompact && isInlineVideoSurface && controlsVisible;
  const offlineDownloadAvailable = runtimeStatus?.capabilities.offlineDownload ?? false;
  const isAndroidDevice = runtimeStatus?.config.device === "android";
  const currentDownloadSourceUrl = isAndroidDevice
    ? (
        resolvedM3u8Url ||
        routeState.m3u8Url ||
        resolvedMediaUrl ||
        routeState.mediaUrl ||
        resolvedMpegtsUrl ||
        routeState.mpegtsUrl ||
        ""
      )
    : (
        resolvedMediaUrl ||
        resolvedMpegtsUrl ||
        resolvedEmbedUrl ||
        resolvedM3u8Url ||
        routeState.mediaUrl ||
        routeState.mpegtsUrl ||
        routeState.embedUrl ||
        routeState.m3u8Url
      );
  const currentDownloadSourceType = currentDownloadSourceUrl
    ? inferOfflineSourceType(
        currentDownloadSourceUrl,
        currentDownloadSourceUrl.toLowerCase().includes(".m3u8") || playerKind === "hls" ? "hls" : "media"
      )
    : "media";
  const canDownloadCurrentEpisode = offlineDownloadAvailable && Boolean(currentDownloadSourceUrl) && movieSlug !== "unknown";
  const currentDownloadId = `${movieSlug}__${formattedEpisodeName}`;
  const currentOfflineItem = offlineDownloads.find((item) => item.id === currentDownloadId);
  const canOpenCurrentOfflineItem = currentOfflineItem ? canOpenOfflineItemExternally(currentOfflineItem) : false;
  const rememberedEmbedResumeTime = Math.max(routeState.resumeAt || 0, playbackTime || 0);
  const showEmbedResumeHint = playerKind === "embed" && rememberedEmbedResumeTime > 0 && !embedResumeHintDismissed;
  const detailHref = movieSlug && movieSlug !== "unknown" ? `/phim/${movieSlug}` : "/";
  const androidBackLabel = isFullscreen ? "Thoát toàn màn hình" : "Quay lại chi tiết phim";
  const androidMetaHint = [currentSourceLabel, resolvedServerName || routeState.serverName].filter(Boolean).join(" · ");

  useEffect(() => {
    const sync = () => setOfflineDownloads(getOfflineDownloads());
    sync();
    return onOfflineDownloadsUpdated(sync);
  }, []);

  useEffect(() => {
    setEmbedResumeHintDismissed(false);
    setEmbedResumeMessage("");
  }, [movieSlug, episodeName, episodeSlug]);

  const renderGestureHud = () => {
    if (!gestureHud) return null;
    return (
      <div className={`cp-player-gesture-hud cp-player-gesture-hud--${gestureHud.side || "center"}`} aria-live="polite">
        <span className={`cp-player-gesture-hud__icon cp-player-gesture-hud__icon--${gestureHud.type}`} aria-hidden="true">
          {gestureHud.type === "seek" ? <IconSeekHud className="cp-player-svg-icon cp-player-svg-icon--lg" /> : gestureHud.type === "volume" ? <IconVolume className="cp-player-svg-icon cp-player-svg-icon--lg" /> : <IconBrightness className="cp-player-svg-icon cp-player-svg-icon--lg" />}
        </span>
        <span className="cp-player-gesture-hud__label">{gestureHud.label}</span>
        <span className="cp-player-gesture-hud__detail">{gestureHud.detail}</span>
      </div>
    );
  };

  const handleDownloadCurrentEpisode = async () => {
    if (!canDownloadCurrentEpisode || !currentDownloadSourceUrl) {
      setDownloadMessage(
        isAndroidDevice
          ? "Tập hiện tại chưa có nguồn m3u8 hoặc file media phù hợp để tải offline trên Android."
          : "Tập hiện tại chưa có nguồn phù hợp để tải."
      );
      return;
    }

    setDownloadBusy(true);
    try {
      await mediaRuntime.startOfflineDownload({
        mediaId: `${movieSlug}__${formattedEpisodeName}`,
        movieSlug,
        movieName: routeState.movieName || movieSlug,
        episodeName: formattedEpisodeName,
        episodeSlug,
        posterUrl: routeState.posterUrl,
        sourceUrl: currentDownloadSourceUrl,
        sourceType: currentDownloadSourceType,
        preferredKind: currentDownloadSourceUrl.toLowerCase().includes(".m3u8") || playerKind === "hls" ? "hls" : "media",
      });
      setDownloadMessage(`Đã bắt đầu tải ${formattedEpisodeName}.`);
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : "Không thể bắt đầu tải tập hiện tại.");
    } finally {
      setDownloadBusy(false);
    }
  };

  const handleOpenDownloadedEpisode = async () => {
    if (!currentOfflineItem) {
      setDownloadMessage("Chưa tìm thấy file đã tải cho tập này.");
      return;
    }
    if (!canOpenCurrentOfflineItem) {
      setDownloadMessage("Bản tải cũ chưa ở dạng file media mở được trên Android. Hãy tải lại để remux.");
      return;
    }

    setDownloadBusy(true);
    try {
      await mediaRuntime.openOfflineItemExternallyById(currentOfflineItem.id);
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : "Không thể mở file đã tải.");
    } finally {
      setDownloadBusy(false);
    }
  };

  const renderSeekFlash = () => {
    if (!seekFlash) return null;
    return (
      <div key={seekFlash.key} className={`cp-player-seek-flash cp-player-seek-flash--${seekFlash.side}`} aria-hidden="true">
        <span className="cp-player-seek-flash__icon">{seekFlash.side === "left" ? <IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--lg" /> : <IconSeekForward className="cp-player-svg-icon cp-player-svg-icon--lg" />}</span>
        <span className="cp-player-seek-flash__value">{seekFlash.label}</span>
      </div>
    );
  };

  const handleAndroidBack = () => {
    if (isFullscreen) {
      onToggleFullscreen();
      return;
    }
    navigate(detailHref);
  };

  const runAndroidSheetAction = (action: () => void) => {
    action();
    closeSidebarSheet();
  };

  const renderAndroidPlaybackActions = (mode: "inline" | "native") => {
    if (mode === "native") {
      return (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Điều khiển phát</p>
            <span className="text-[11px] text-slate-500">{isNativePlayerActive ? "Native đang mở" : "Native đã đóng"}</span>
          </div>
          <div className="cp-player-mobile-menu__actions">
            <button
              type="button"
              onClick={() => runAndroidSheetAction(() => relaunchNativePlayer())}
              disabled={isNativePlayerActive}
              className="cp-player-mobile-menu__button"
            >
              <span className="cp-player-mobile-menu__button-icon" aria-hidden="true">
                <IconPlay className="cp-player-svg-icon cp-player-svg-icon--fill cp-player-svg-icon--sm" />
              </span>
              <span>{isNativePlayerActive ? "Player đang mở..." : "Mở player native"}</span>
            </button>
          </div>
        </div>
      );
    }

    const fullscreenActionLabel = isFullscreen
      ? fullscreenOrientationMode === "landscape" ? "Xoay dọc" : "Xoay ngang"
      : "Toàn màn hình";

    return (
      <div className="cp-control-slab space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Điều khiển phát</p>
          <span className="text-[11px] text-slate-500">{isFullscreen ? "Đang fullscreen" : "Trong khung"}</span>
        </div>
        <div className="cp-player-mobile-menu__actions">
          <button type="button" onClick={() => runAndroidSheetAction(() => {
            if (isFullscreen) {
              toggleFullscreenOrientation();
              return;
            }
            enterLandscapeFullscreen();
          })} className="cp-player-mobile-menu__button">
            <span className="cp-player-mobile-menu__button-icon" aria-hidden="true">
              {isFullscreen ? <IconRotate className="cp-player-svg-icon cp-player-svg-icon--sm" /> : <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--sm" />}
            </span>
            <span>{fullscreenActionLabel}</span>
          </button>
          <button type="button" onClick={() => runAndroidSheetAction(() => toggleAspectMode())} className="cp-player-mobile-menu__button">
            <span className="cp-player-mobile-menu__button-icon" aria-hidden="true">
              <IconAspect className="cp-player-svg-icon cp-player-svg-icon--sm" />
            </span>
            <span>Tỷ lệ video: {aspectModeLabel}</span>
          </button>
          <button type="button" onClick={() => runAndroidSheetAction(() => togglePlayerLock())} className="cp-player-mobile-menu__button">
            <span className="cp-player-mobile-menu__button-icon" aria-hidden="true">
              <IconLock className="cp-player-svg-icon cp-player-svg-icon--sm" />
            </span>
            <span>Khóa điều khiển</span>
          </button>
        </div>
      </div>
    );
  };

  const renderVideoControls = () => {
    if (!isInlineVideoSurface) return null;

    if (isAndroidCompact) {
      return (
        <div className={`cp-player-mobile-overlay pointer-events-none absolute inset-0 z-10 ${(controlsVisible || isPlayerLocked) ? "is-visible" : "is-hidden"}`}>
          {!isPlayerLocked && (
            <>
              <div className="cp-player-mobile-meta" data-player-control="true">
                <button
                  type="button"
                  onClick={() => handleAndroidBack()}
                  className="cp-player-mobile-topbutton pointer-events-auto"
                  aria-label={androidBackLabel}
                >
                  <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                    <IconBack className="cp-player-svg-icon cp-player-svg-icon--md" />
                  </span>
                </button>
                <div className="cp-player-mobile-meta__copy">
                  <span className="cp-player-mobile-meta__title">{formatEpisodeLabel(episodeName)}</span>
                  {androidMetaHint && <span className="cp-player-mobile-meta__hint">{androidMetaHint}</span>}
                </div>
                {hasCompactOptionsSheet && (
                  <button
                    type="button"
                    onClick={() => openSidebarSheet()}
                    className="cp-player-mobile-topbutton pointer-events-auto"
                    aria-label={compactOptionsLabel}
                  >
                    <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                      <IconMore className="cp-player-svg-icon cp-player-svg-icon--md" />
                    </span>
                  </button>
                )}
              </div>

              {showAndroidCenterTransport && (
                <div className="cp-player-mobile-center-controls" data-player-control="true">
                  <button type="button" onClick={() => seekBy(-10)} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button pointer-events-auto" aria-label="Tua lùi 10 giây">
                    <span className="cp-player-mobile-play__icon" aria-hidden="true">
                      <IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--lg" />
                    </span>
                  </button>
                  <button type="button" onClick={() => togglePlayPause()} className="cp-player-icon cp-player-icon-primary cp-player-icon-touch cp-player-mobile-center-button cp-player-mobile-center-button-primary pointer-events-auto" aria-label={isPlaying ? "Tạm dừng" : "Phát"}>
                    <span className="cp-player-mobile-play__icon" aria-hidden="true">
                      {isPlaying ? <IconPause className="cp-player-svg-icon cp-player-svg-icon--xl" /> : <IconPlay className="cp-player-svg-icon cp-player-svg-icon--fill cp-player-svg-icon--xl" />}
                    </span>
                  </button>
                  <button type="button" onClick={() => seekBy(10)} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button pointer-events-auto" aria-label="Tua tới 10 giây">
                    <span className="cp-player-mobile-play__icon" aria-hidden="true">
                      <IconSeekForward className="cp-player-svg-icon cp-player-svg-icon--lg" />
                    </span>
                  </button>
                </div>
              )}

              <div className={`cp-player-controls-mobile ${isFullscreen ? "cp-player-controls-mobile-fullscreen" : ""}`} data-player-control="true">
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
                  onPointerDown={() => beginSliderSeek()}
                  onPointerUp={finishSliderSeek}
                  onPointerCancel={finishSliderSeek}
                  className="cp-player-progress cp-player-progress-touch pointer-events-auto"
                  style={progressTrackStyle}
                  data-player-control="true"
                  aria-label="Thanh tua video"
                />
              </div>
            </>
          )}

          {isPlayerLocked && (
            <div className="cp-player-mobile-lockdock">
              <button type="button" onClick={() => togglePlayerLock()} className="cp-player-mobile-lockchip pointer-events-auto" aria-label="Mở khóa điều khiển">
                <span className="cp-player-mobile-lockchip__icon" aria-hidden="true"><IconUnlock className="cp-player-svg-icon cp-player-svg-icon--sm" /></span>
                <span className="cp-player-mobile-lockchip__text">Mở khóa</span>
              </button>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className={`cp-player-desktop-overlay pointer-events-none absolute inset-0 z-10 transition-opacity duration-200 ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
        <div className="cp-player-desktop-top" data-player-control="true">
          <div className="cp-player-desktop-badge">
            <span className="cp-player-desktop-badge__title">{formatEpisodeLabel(episodeName)}</span>
            <span className="cp-player-desktop-badge__meta">{currentSourceLabel} · {currentQualityLabel}</span>
          </div>
          <div className="cp-player-desktop-actions">
            <button type="button" onClick={() => setIsTheaterMode((prev) => !prev)} className="cp-player-chip-button pointer-events-auto">
              {isTheaterMode ? "Thu nhỏ" : "Mở rộng"}
            </button>
            <button type="button" onClick={() => onToggleFullscreen()} className="cp-player-chip-button pointer-events-auto">
              {isFullscreen ? "Thoát fullscreen" : "Fullscreen"}
            </button>
          </div>
        </div>

        <div className="cp-player-desktop-center" data-player-control="true">
          <button type="button" onClick={() => seekBy(-10)} className="cp-player-icon cp-player-icon-compact cp-player-desktop-skip pointer-events-auto" aria-label="Tua lùi 10 giây">
            <IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--md" />
            <span className="cp-player-desktop-skip__label">10</span>
          </button>
          <button type="button" onClick={() => togglePlayPause()} className="cp-player-icon cp-player-icon-primary cp-player-icon-large pointer-events-auto" aria-label={isPlaying ? "Tạm dừng" : "Phát"}>
            {isPlaying ? <IconPause className="cp-player-svg-icon cp-player-svg-icon--lg" /> : <IconPlay className="cp-player-svg-icon cp-player-svg-icon--fill cp-player-svg-icon--lg" />}
          </button>
          <button type="button" onClick={() => seekBy(10)} className="cp-player-icon cp-player-icon-compact cp-player-desktop-skip pointer-events-auto" aria-label="Tua nhanh 10 giây">
            <IconSeekForward className="cp-player-svg-icon cp-player-svg-icon--md" />
            <span className="cp-player-desktop-skip__label">10</span>
          </button>
        </div>

        <div className="cp-player-desktop-bottom" data-player-control="true">
          <div className="cp-player-desktop-progress-meta">
            <span>{formatDuration(playbackTime)}</span>
            <span>{playbackDurationLabel}</span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(playbackDuration, 0)}
            step="0.1"
            value={Math.min(playbackTime, playbackDuration || playbackTime)}
            onChange={(event) => onSeekChange(Number(event.target.value))}
            onMouseDown={() => beginSliderSeek()}
            onMouseUp={finishSliderSeek}
            onTouchStart={() => beginSliderSeek()}
            onTouchEnd={finishSliderSeek}
            className="cp-player-progress pointer-events-auto"
            style={progressTrackStyle}
            data-player-control="true"
            aria-label="Thanh tua video"
          />
        </div>
      </div>
    );
  };

  const renderPlayerOptionsPanel = (options: { compact?: boolean; androidPlaybackMode?: "inline" | "native" | null } = {}) => {
    const compact = options.compact ?? false;
    const androidPlaybackMode = options.androidPlaybackMode ?? null;

    return (
    <div className="cp-soft-list">
      {androidPlaybackMode && renderAndroidPlaybackActions(androidPlaybackMode)}
      {playerKind === "hls" && qualityOptions.length > 1 && (
        <div className="cp-control-slab space-y-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chất lượng</label>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => handleQualityChange(-1)} className={`cp-btn text-xs ${selectedQualityLevel === -1 ? "cp-btn-primary" : "cp-btn-ghost"}`}>
              Tự động
            </button>
            {qualityOptions.map((quality, idx) => (
              <button
                key={idx}
                onClick={() => handleQualityChange(idx)}
                className={`cp-btn text-xs ${selectedQualityLevel === idx ? "cp-btn-primary" : "cp-btn-ghost"}`}
                title={quality.bitrate ? `${Math.ceil(quality.bitrate / 1024)} Kbps` : undefined}
              >
                {quality.height}p
              </button>
            ))}
          </div>
        </div>
      )}

      {availableServers.length > 0 && (
        <div className="cp-control-slab space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Server</p>
          <div className="flex flex-wrap gap-2">
            {availableServers.map((server) => {
              const active = server.name === (currentServer?.name || "");
              return (
                <button
                  key={server.name}
                  type="button"
                  onClick={() => onChangeServer(server.name)}
                  aria-label={`Chọn ${server.name}`}
                  className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                >
                  {server.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {currentServer && (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Danh sách tập</p>
            <span className="text-[11px] text-slate-500">{currentServer.items.length} tập</span>
          </div>
          <div className={compact ? "cp-episode-grid cp-episode-grid-compact" : "cp-episode-grid"}>
            {currentServer.items.map((ep, index) => {
              const active = (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName;
              const canPlay = ep.link_embed || ep.link_m3u8;
              const label = formatEpisodeLabel(ep.name || `Tập ${index + 1}`);
              return canPlay ? (
                <button
                  key={`${currentServer.name}-${ep.name}-${index}`}
                  type="button"
                  onClick={() => {
                    jumpToEpisode(ep, currentServer.name);
                    if (isAndroidCompact) closeSidebarSheet();
                  }}
                  aria-label={`Phát ${label}`}
                  className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                >
                  {label}
                </button>
              ) : (
                <span key={`${currentServer.name}-${ep.name}-${index}`} className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-slate-200">
                  {label}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
    );
  };

  if (isNativeAndroidSurface) {
    return (
      <section className="mx-auto flex min-h-screen w-full max-w-4xl flex-col justify-center px-4 py-6 sm:px-8">
        {playerError && <div className="cp-error">{playerError}</div>}

        {isResolvingSource && !resolvedM3u8Url && !resolvedMediaUrl && (
          <div className="cp-control-slab text-sm text-slate-300">Đang chuẩn bị Android native player cho tập này...</div>
        )}

        {!isResolvingSource && !resolvedM3u8Url && !resolvedMediaUrl && !resolvedEmbedUrl && !resolvedMpegtsUrl && (
          <div className="cp-error">Không tìm thấy nguồn phát Android phù hợp cho tập này. Bạn có thể quay lại trang chi tiết để đổi server hoặc tập khác.</div>
        )}

        <div className="cp-detail-section space-y-5 p-5 sm:p-6">
          <div className="space-y-2">
            <p className="cp-eyebrow">Android Player</p>
            <h1 className="cp-title-page">{formatEpisodeLabel(episodeName)}</h1>
            <p className="cp-subtitle">
              Android đang ưu tiên player native riêng để giữ luồng phát gọn, ít lớp điều khiển hơn và đồng bộ tiến trình ổn định hơn.
            </p>
          </div>

          <div className="space-y-1.5 text-sm text-slate-300">
            <p>Tiến trình gần nhất: {formatDuration(playbackTime)} / {playbackDurationLabel}</p>
            <p>Nguồn: {currentSourceLabel}{resolvedServerName ? ` · Server: ${resolvedServerName}` : ""}</p>
            <p>{isNativePlayerActive ? "Player native đang mở toàn màn hình." : "Player native đã đóng, có thể mở lại bất cứ lúc nào."}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => relaunchNativePlayer()}
              disabled={isNativePlayerActive}
              className="cp-btn cp-btn-primary"
            >
              {isNativePlayerActive ? "Player đang mở..." : "Mở player native"}
            </button>
            {hasCompactOptionsSheet && (
              <button type="button" onClick={() => openSidebarSheet()} className="cp-btn cp-btn-ghost">
                {compactOptionsLabel}
              </button>
            )}
            <Link to={detailHref} className="cp-btn cp-btn-ghost">
              Quay lại chi tiết phim
            </Link>
          </div>
        </div>

        {isAndroidCompact && sidebarOpen && (
          <div className="cp-mobile-sheet-backdrop" role="presentation" onClick={() => closeSidebarSheet()}>
            <aside
              className="cp-mobile-player-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="Tùy chọn phát Android"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Android native</p>
                  <h2 className="text-base font-semibold text-white">{formatEpisodeLabel(episodeName)}</h2>
                </div>
                <button type="button" onClick={() => closeSidebarSheet()} className="cp-player-icon" aria-label="Đóng tùy chọn phát">
                  ×
                </button>
              </div>
              {renderPlayerOptionsPanel({ compact: true, androidPlaybackMode: "native" })}
            </aside>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className={`mx-auto w-full space-y-5 px-4 py-6 sm:px-8 ${isTheaterMode || isFullscreen ? "max-w-none" : "max-w-7xl"}`}>
      {!isFullscreen && (
        <>
          <div className="cp-detail-section cp-reveal p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="cp-eyebrow">Player</p>
                <h1 className="cp-title-page mt-2">Đang xem: {formatEpisodeLabel(episodeName)}</h1>
                <p className="cp-subtitle mt-2">Player dark-only, runtime playback thống nhất cho desktop lẫn Android compact.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {resolvedServerName && <span className="cp-chip">Server: {resolvedServerName}</span>}
                <span className="cp-chip">Nguồn phát: {currentSourceLabel}</span>
                <span className="cp-chip">Chất lượng: {currentQualityLabel}</span>
                <span className="cp-chip">Tiến trình: {Math.floor(progressPercent)}%</span>
              </div>
            </div>
            {downloadMessage && (
              <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
                {downloadMessage}
              </p>
            )}
            {embedResumeMessage && (
              <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
                {embedResumeMessage}
              </p>
            )}
          </div>

          <div className="cp-reveal flex flex-wrap items-center gap-2 text-xs" style={{ animationDelay: "45ms" }}>
            <Link to={detailHref} className="cp-btn cp-btn-ghost">
              Quay lại chi tiết phim
            </Link>
            <Link to="/" className="cp-btn cp-btn-ghost">
              Về trang chủ
            </Link>
            {!isAndroidDevice && (
              <button
                type="button"
                onClick={() => {
                  handleDownloadCurrentEpisode().catch(() => {
                    setDownloadBusy(false);
                  });
                }}
                disabled={!canDownloadCurrentEpisode || downloadBusy}
                className="cp-btn cp-btn-secondary"
              >
                {downloadBusy ? "Đang chuẩn bị tải..." : "Tải tập đang phát"}
              </button>
            )}
            {!isAndroidDevice && canOpenCurrentOfflineItem && (
                <button
                  type="button"
                  onClick={() => {
                    handleOpenDownloadedEpisode().catch(() => {
                      setDownloadBusy(false);
                  });
                }}
                disabled={downloadBusy}
                className="cp-btn cp-btn-secondary"
                >
                  {downloadBusy ? "Đang mở..." : "Mở file đã tải"}
                </button>
              )}
            {!isAndroidDevice && currentOfflineItem?.status === "completed" && needsOfflineRemuxRedownload(currentOfflineItem) && (
                <button
                  type="button"
                  onClick={() => {
                    handleDownloadCurrentEpisode().catch(() => {
                      setDownloadBusy(false);
                    });
                  }}
                  disabled={downloadBusy || !canDownloadCurrentEpisode}
                  className="cp-btn cp-btn-secondary"
                >
                  {downloadBusy ? "Đang tải lại..." : "Tải lại để remux"}
                </button>
              )}
            {!isAndroidCompact && (
              <button type="button" onClick={() => setSidebarOpen((prev) => !prev)} className="cp-btn cp-btn-ghost">
                {sidebarOpen ? "Ẩn danh sách tập" : "Mở danh sách tập"}
              </button>
            )}
          </div>
        </>
      )}

      {playerError && <div className="cp-error">{playerError}</div>}

      {isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMpegtsUrl && !resolvedMediaUrl && (
        <div className="cp-control-slab text-sm text-slate-300">Đang tải nguồn phát cho tập này...</div>
      )}

      {!isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMpegtsUrl && !resolvedMediaUrl && (
        <div className="cp-error">Không tìm thấy nguồn phát cho tập này. Bạn có thể quay lại trang chi tiết để đổi server hoặc tập khác.</div>
      )}

      <div className={`cp-player-layout ${isTheaterMode || isFullscreen ? "cp-player-layout-expanded" : ""}`}>
        <div className="cp-player-main space-y-4">
          {autoplayCountdown > 0 && (
            <div className="cp-detail-section p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1">
                  <p className="text-sm font-medium text-white">
                    Phát tập tiếp theo trong <span className="font-bold text-amber-300">{autoplayCountdown}</span> giây
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{nextEpisode ? formatEpisodeLabel(nextEpisode.name || "Tập tiếp theo") : "Tập tiếp theo"}</p>
                </div>
                <button onClick={() => clearAutoplay()} className="cp-btn cp-btn-ghost text-sm">
                  Hủy
                </button>
              </div>

              <div className="mt-3 h-2 overflow-hidden rounded-full border border-white/15 bg-white/10">
                <div className="cp-progress-fill h-full rounded-full transition-all duration-1000" style={{ width: `${autoplayProgressPercent}%` }} />
              </div>
            </div>
          )}

          <div
            ref={playerContainerRef}
            className={`cp-player-stage cp-player-shell ${isFullscreen ? "cp-player-shell-fullscreen" : ""} ${isFullscreen ? `cp-player-shell-fullscreen-${fullscreenOrientationMode}` : ""} ${isPlayerLocked ? "cp-player-shell-locked" : ""}`}
            onMouseMove={() => revealControls()}
            onTouchStart={() => {
              if (!isAndroidCompact) revealControls();
            }}
          >
            {isNativeAndroidSurface ? (
              <div className="cp-player-media-frame">
                <div className="flex h-full min-h-[18rem] flex-col items-center justify-center gap-4 bg-black px-6 text-center">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Android Native Player</p>
                    <h2 className="text-lg font-semibold text-white">{formatEpisodeLabel(episodeName)}</h2>
                    <p className="text-sm text-slate-300">
                      {isNativePlayerActive
                        ? "Đang phát bằng player native toàn màn hình. Khi thoát player, tiến trình xem sẽ được đồng bộ lại trong app."
                        : "Tập này đang dùng player native riêng trên Android để có fullscreen, gesture và điều khiển ổn định hơn."}
                    </p>
                    <p className="text-xs text-slate-500">Nguồn: {currentSourceLabel} · Server: {resolvedServerName || routeState.serverName || "Mặc định"}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => relaunchNativePlayer()}
                      disabled={isNativePlayerActive}
                      className="cp-btn cp-btn-primary"
                    >
                      {isNativePlayerActive ? "Player đang mở..." : "Mở lại player native"}
                    </button>
                    <span className="cp-chip">Tiến trình gần nhất: {formatDuration(playbackTime)} / {playbackDurationLabel}</span>
                  </div>
                </div>
              </div>
            ) : (resolvedM3u8Url || resolvedMpegtsUrl || resolvedMediaUrl) ? (
              <div className={`cp-player-media-frame cp-player-media-frame--aspect-${playerAspectMode}`}>
                <video
                  ref={videoRef}
                  className={`h-full w-full bg-black cp-player-video cp-player-video--aspect-${playerAspectMode}`}
                  autoPlay
                  playsInline
                  title={`Trình phát ${formatEpisodeLabel(episodeName)}`}
                  onClick={() => {
                    if (controlsVisible) hideControls();
                    else revealControls();
                  }}
                />
                {isAndroidTapOverlayEnabled && (
                  <div
                    className="cp-player-gesture-layer"
                    onPointerDown={handleGesturePointerDown}
                    onPointerMove={handleGesturePointerMove}
                    onPointerUp={finishMobileGesture}
                    onPointerCancel={cancelMobileGesture}
                    aria-label="Vùng thao tác một tay"
                  />
                )}
                {isAndroidCompact && isFullscreen && (
                  <div className="cp-player-brightness-overlay" style={{ opacity: clampNumber(1 - brightnessLevel, 0, 0.65) }} aria-hidden="true" />
                )}
                {renderSeekFlash()}
                {renderGestureHud()}
                {renderVideoControls()}
              </div>
            ) : resolvedEmbedUrl ? (
              <div className="cp-player-media-frame">
                <div className={`pointer-events-none absolute inset-x-0 top-0 z-10 p-3 transition-opacity ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
                  <div className="rounded-2xl bg-black/45 px-3 py-2 backdrop-blur">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs text-slate-200">
                        <p className="font-semibold text-white">{formatEpisodeLabel(episodeName)}</p>
                        <p>Nguồn embed, chỉ hỗ trợ fullscreen ở mức app.</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!isAndroidCompact && (
                          <button type="button" onClick={() => setIsTheaterMode((prev) => !prev)} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                            {isTheaterMode ? "Thu nhỏ player" : "Mở rộng player"}
                          </button>
                        )}
                        <button type="button" onClick={() => onToggleFullscreen()} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                          {isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
                        </button>
                        {isAndroidCompact && isFullscreen && hasCompactOptionsSheet && (
                          <button type="button" onClick={() => openSidebarSheet()} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                            {compactOptionsLabel}
                          </button>
                        )}
                      </div>
                    </div>
                    {showEmbedResumeHint && (
                      <div className="pointer-events-auto mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-3 text-left">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200">Mốc xem lại</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-amber-300/25 bg-black/25 px-3 py-1 text-sm font-bold text-white">
                            {formatDuration(rememberedEmbedResumeTime)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const timestamp = formatDuration(rememberedEmbedResumeTime);
                              if (navigator.clipboard?.writeText) {
                                void navigator.clipboard.writeText(timestamp)
                                  .then(() => setEmbedResumeMessage(`Đã sao chép mốc ${timestamp}. Bạn có thể dán hoặc đối chiếu để tua tay trong player nhúng.`))
                                  .catch(() => setEmbedResumeMessage(`Mốc xem lại: ${timestamp}. Hãy tua tay tới mốc này trong player nhúng.`));
                              } else {
                                setEmbedResumeMessage(`Mốc xem lại: ${timestamp}. Hãy tua tay tới mốc này trong player nhúng.`);
                              }
                            }}
                            className="cp-btn cp-btn-ghost text-xs"
                          >
                            Sao chép mốc
                          </button>
                          <button
                            type="button"
                            onClick={() => setEmbedResumeHintDismissed(true)}
                            className="cp-btn cp-btn-ghost text-xs"
                          >
                            Ẩn
                          </button>
                        </div>
                        <p className="mt-2 text-xs leading-5 text-amber-50/85">
                          Nguồn embed chạy trong iframe nên app không thể tua tự động theo lịch sử xem như HLS hoặc media trực tiếp. Hãy dùng thanh tua của player nhúng và nhảy tới mốc này.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
                <iframe
                  src={resolvedEmbedUrl}
                  className="h-full w-full"
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  allowFullScreen
                  loading="eager"
                  referrerPolicy="no-referrer"
                  title={`Trình phát ${formatEpisodeLabel(episodeName)}`}
                  onLoad={() => {
                    revealControls();
                    syncPlayerViewport();
                  }}
                />
              </div>
            ) : (
              <div className="cp-detail-section p-5 text-sm text-slate-300">Khu vực phát sẽ hiển thị tại đây khi có nguồn phát hợp lệ.</div>
            )}
          </div>
        </div>
        {isAndroidCompact && !isFullscreen && !isVideoPlayerKind(playerKind) && (
          <div className="cp-mobile-player-actions">
            <button type="button" onClick={() => onToggleFullscreen()} className="cp-btn cp-btn-primary">
              Toàn màn hình
            </button>
            {hasCompactOptionsSheet && (
              <button type="button" onClick={() => openSidebarSheet()} className="cp-btn cp-btn-ghost">
                {compactOptionsLabel}
              </button>
            )}
          </div>
        )}

        {isAndroidCompact && sidebarOpen && (
          <div className={`cp-mobile-sheet-backdrop ${isFullscreen ? "cp-mobile-sheet-backdrop-player" : ""}`} role="presentation" onClick={() => closeSidebarSheet()}>
            <aside
              className={`cp-mobile-player-sheet ${isFullscreen ? "cp-mobile-player-sheet-fullscreen" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label="Tùy chọn phát"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Tùy chọn phát</p>
                  <h2 className="text-base font-semibold text-white">{formatEpisodeLabel(episodeName)}</h2>
                </div>
                <button type="button" onClick={() => closeSidebarSheet()} className="cp-player-icon" aria-label="Đóng tùy chọn phát">
                  ×
                </button>
              </div>
              {renderPlayerOptionsPanel({ compact: true, androidPlaybackMode: isInlineVideoSurface ? "inline" : null })}
            </aside>
          </div>
        )}

        {!isAndroidCompact && sidebarOpen && !isFullscreen && (
          <aside className={`cp-player-sidebar p-4 ${isTheaterMode ? "cp-player-sidebar-compact" : ""}`}>
            {renderPlayerOptionsPanel()}
          </aside>
        )}
      </div>
    </section>
  );
}
