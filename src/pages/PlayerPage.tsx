import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { navigateBackWithFallback, useAndroidBackHandler } from "../lib/android-navigation";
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

function IconUnlock({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="5" y="11" width="14" height="9" rx="2.2" /><path d="M16 11V8.8a4 4 0 0 0-7.8-1.3" /></PlayerSvg>;
}

function IconLock({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="5" y="11" width="14" height="9" rx="2.2" /><path d="M8 11V8.7a4 4 0 1 1 8 0V11" /></PlayerSvg>;
}

function IconFullscreen({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M8 4H4v4" /><path d="M16 4h4v4" /><path d="M20 16v4h-4" /><path d="M4 16v4h4" /></PlayerSvg>;
}

function IconLightsOff({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M9 18h6" /><path d="M10 21h4" /><path d="M8.5 14.5A5.5 5.5 0 1 1 17 10a5.2 5.2 0 0 1-1.6 3.7c-.9.9-1.4 1.6-1.4 2.3H10c0-.7-.5-1.5-1.4-2.3A5.08 5.08 0 0 1 7 10" /><path d="m4 4 16 16" /></PlayerSvg>;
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

function IconRotate({ className }: IconProps) {
  return <PlayerSvg className={className}><path d="M4 12a8 8 0 0 1 13.7-5.7L20 8.7V4" /><path d="M20 12a8 8 0 0 1-13.7 5.7L4 15.3V20" /></PlayerSvg>;
}

function IconAspect({ className }: IconProps) {
  return <PlayerSvg className={className}><rect x="4" y="6" width="16" height="12" rx="2.2" /><path d="M8 9h8" /><path d="M8 15h5" /></PlayerSvg>;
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
      qualityOptions,
      selectedQualityLevel,
      sidebarOpen,
      isTheaterMode,
      isLightsOff,
      isFullscreen,
      fullscreenOrientationMode,
      isAutoRotateEnabled,
      playerAspectMode,
      controlsVisible,
      isPlayerLocked,
      isPlaying,
      playbackTime,
      playbackDuration,
      brightnessLevel,
      sleepTimerMinutes,
      sleepTimerRemainingSeconds,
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
      handlePlayerPointerEnter,
      handlePlayerPointerLeave,
      handleGesturePointerDown,
      handleGesturePointerMove,
      finishMobileGesture,
      cancelMobileGesture,
      togglePlayerLock,
      enterLandscapeFullscreen,
      toggleFullscreenOrientation,
      toggleAspectMode,
      setAspectMode,
      handleQualityChange,
      onSeekChange,
      beginSliderSeek,
      finishSliderSeek,
      setSleepTimer,
      clearAutoplay,
      onChangeServer,
      jumpToEpisode,
      setIsTheaterMode,
      setIsLightsOff,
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
  const normalizedCurrentDownloadSourceUrl = typeof currentDownloadSourceUrl === "string" ? currentDownloadSourceUrl : String(currentDownloadSourceUrl || "");
  const currentDownloadPrefersHls = normalizedCurrentDownloadSourceUrl.toLowerCase().includes(".m3u8") || playerKind === "hls";
  const currentDownloadSourceType = currentDownloadSourceUrl
    ? inferOfflineSourceType(
        normalizedCurrentDownloadSourceUrl,
        currentDownloadPrefersHls ? "hls" : "media"
      )
    : "media";
  const canDownloadCurrentEpisode = offlineDownloadAvailable && Boolean(currentDownloadSourceUrl) && movieSlug !== "unknown";
  const currentDownloadId = `${movieSlug}__${formattedEpisodeName}`;
  const currentOfflineItem = offlineDownloads.find((item) => item.id === currentDownloadId);
  const canOpenCurrentOfflineItem = currentOfflineItem ? canOpenOfflineItemExternally(currentOfflineItem) : false;
  const rememberedEmbedResumeTime = Math.max(routeState.resumeAt || 0, playbackTime || 0);
  const showEmbedResumeHint = playerKind === "embed" && rememberedEmbedResumeTime > 0 && !embedResumeHintDismissed;
  const detailHref = movieSlug && movieSlug !== "unknown" ? `/phim/${movieSlug}` : "/";
  const androidBackLabel = isFullscreen ? "Thoát toàn màn hình" : "Quay lại";
  const androidMetaHint = [currentSourceLabel, resolvedServerName || routeState.serverName].filter(Boolean).join(" · ");
  const androidMovieTitle = routeState.movieName || movieSlug || "CyPhim";
  const androidPosterUrl = routeState.posterUrl || "";
  const isDesktopLightsOff = !isAndroidCompact && isLightsOff;
  const isDesktopPlayerExpanded = !isAndroidCompact && (isFullscreen || isLightsOff || isTheaterMode);
  const playbackRemainingLabel = playbackDuration > 0 ? formatDuration(Math.max(0, playbackDuration - playbackTime)) : "--:--";
  const androidNextEpisodeLabel = nextEpisode ? formatEpisodeLabel(nextEpisode.name || "Tập tiếp theo") : "";
  const androidInfoChips = [
    resolvedServerName || routeState.serverName,
    currentSourceLabel,
    currentQualityLabel !== "auto" ? currentQualityLabel : "Tự động",
  ].filter(Boolean);
  const useUnifiedGestureHud = isAndroidCompact && isFullscreen && isInlineVideoSurface;
  const currentEpisodeIndex = useMemo(() => {
    if (!currentServer) return -1;
    return currentServer.items.findIndex((ep) => (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName);
  }, [currentServer, episodeName, episodeSlug]);
  const androidInlineEpisodeItems = useMemo(() => {
    if (!currentServer) return [];
    const items = currentServer.items;
    if (items.length <= 18) return items;
    const safeIndex = currentEpisodeIndex >= 0 ? currentEpisodeIndex : 0;
    const start = Math.max(0, safeIndex - 5);
    const end = Math.min(items.length, start + 12);
    const normalizedStart = Math.max(0, end - 12);
    return items.slice(normalizedStart, end);
  }, [currentEpisodeIndex, currentServer]);
  const shouldShowAllEpisodesEntry = Boolean(currentServer && currentServer.items.length > androidInlineEpisodeItems.length);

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
    const hudSide = useUnifiedGestureHud ? "center" : (gestureHud.side || "center");
    return (
      <div
        className={`cp-player-gesture-hud cp-player-gesture-hud--${hudSide} ${gestureHud.placement === "top" ? "cp-player-gesture-hud--top" : ""} ${gestureHud.tone === "seek-compact" ? "cp-player-gesture-hud--seek-compact" : ""} ${useUnifiedGestureHud ? "cp-player-gesture-hud--stacked" : ""}`}
        aria-live="polite"
      >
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
        sourceUrl: normalizedCurrentDownloadSourceUrl,
        sourceType: currentDownloadSourceType,
        preferredKind: currentDownloadPrefersHls ? "hls" : "media",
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
    if (sidebarOpen) {
      closeSidebarSheet();
      return true;
    }
    if (isFullscreen) {
      onToggleFullscreen();
      return true;
    }
    if (routeState.origin?.href) {
      navigateBackWithFallback(navigate, routeState.origin.href);
      return true;
    }
    navigateBackWithFallback(navigate, detailHref);
    return true;
  };

  useAndroidBackHandler(Boolean(isAndroidCompact), handleAndroidBack);

  const toggleDesktopLightsOff = () => {
    if (isAndroidCompact) return;
    if (!isLightsOff) {
      setSidebarOpen(false);
    }
    setIsLightsOff((prev: boolean) => !prev);
    revealControls();
  };

  const toggleDesktopSidebar = () => {
    setSidebarOpen((prev: boolean) => !prev);
    revealControls();
  };

  const renderDesktopControlRailButtons = () => (
    <>
      <button
        type="button"
        onClick={() => toggleDesktopSidebar()}
        className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
        aria-label={sidebarOpen ? "Ẩn danh sách tập" : "Danh sách tập"}
      >
        <IconMore className="cp-player-svg-icon cp-player-svg-icon--md" />
        <span>{sidebarOpen ? "Ẩn tập" : "Danh sách tập"}</span>
      </button>
      <button
        type="button"
        onClick={() => onToggleFullscreen()}
        className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
        aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
      >
        <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--md" />
        <span>{isFullscreen ? "Thoát fullscreen" : "Toàn màn hình"}</span>
      </button>
      <button
        type="button"
        onClick={() => toggleDesktopLightsOff()}
        className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
        aria-label={isLightsOff ? "Bật giao diện lại" : "Tắt đèn"}
      >
        <IconLightsOff className="cp-player-svg-icon cp-player-svg-icon--md" />
        <span>{isLightsOff ? "Bật giao diện" : "Tắt đèn"}</span>
      </button>
      {!isLightsOff && (
        <button
          type="button"
          onClick={() => setIsTheaterMode((prev) => !prev)}
          className="cp-player-mobile-action cp-player-mobile-action--desktop-label pointer-events-auto"
          aria-label={isTheaterMode ? "Thu nhỏ player" : "Mở rộng player"}
        >
          <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--md" />
          <span>{isTheaterMode ? "Thu nhỏ" : "Mở rộng"}</span>
        </button>
      )}
    </>
  );

  const renderDesktopControlRailActions = () => (
    <div className="cp-player-mobile-actions cp-player-mobile-actions--desktop" data-player-control="true">
      {renderDesktopControlRailButtons()}
    </div>
  );

  const renderDesktopPlayerOverlay = (options: { embed?: boolean } = {}) => {
    const isEmbed = options.embed ?? false;
    return (
      <div className={`cp-player-desktop-overlay-modern pointer-events-none absolute inset-0 z-10 ${controlsVisible ? "is-visible" : "is-hidden"}`}>
        <div className="cp-player-desktop-overlay-modern__top" data-player-control="true">
          <div className={`cp-player-desktop-meta-strip ${isDesktopPlayerExpanded ? "cp-player-desktop-meta-strip--expanded" : ""}`}>
            <div className="cp-player-desktop-meta-pill__copy cp-player-desktop-meta-pill__copy--band">
              <span className="cp-player-desktop-meta-pill__title">{androidMovieTitle}</span>
              <span className="cp-player-desktop-meta-pill__divider" aria-hidden="true">•</span>
              <span className="cp-player-desktop-meta-pill__hint cp-player-desktop-meta-pill__hint--strong">{formatEpisodeLabel(episodeName)}</span>
              {androidMetaHint && (
                <>
                  <span className="cp-player-desktop-meta-pill__divider" aria-hidden="true">•</span>
                  <span className="cp-player-desktop-meta-pill__hint">{androidMetaHint}</span>
                </>
              )}
              {autoplayCountdown > 0 && androidNextEpisodeLabel && (
                <>
                  <span className="cp-player-desktop-meta-pill__divider" aria-hidden="true">•</span>
                  <span className="cp-player-desktop-meta-pill__hint">Tiếp theo sau {autoplayCountdown}s: {androidNextEpisodeLabel}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {!isEmbed && (
          <div className="cp-player-mobile-center-controls cp-player-mobile-center-controls--desktop" data-player-control="true">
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

        <div className={`cp-player-desktop-overlay-modern__bottom ${isDesktopPlayerExpanded ? "cp-player-desktop-overlay-modern__bottom--expanded" : ""}`} data-player-control="true">
          {!isEmbed ? (
            <>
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
                onMouseDown={() => beginSliderSeek()}
                onMouseUp={finishSliderSeek}
                onTouchStart={() => beginSliderSeek()}
                onTouchEnd={finishSliderSeek}
                className={`cp-player-progress cp-player-progress-desktop-modern ${isDesktopPlayerExpanded ? "cp-player-progress-desktop-modern--expanded" : ""} pointer-events-auto`}
                style={progressTrackStyle}
                data-player-control="true"
                aria-label="Thanh tua video"
              />
            </>
          ) : (
            <div className="cp-player-desktop-embed-note">
              <p className="cp-player-desktop-embed-note__title">{formatEpisodeLabel(episodeName)}</p>
              <p className="cp-player-desktop-embed-note__body">
                {showEmbedResumeHint ? "Nguồn embed phát cơ bản. Mốc xem lại nằm ngay bên dưới." : "Nguồn embed phát cơ bản trong app."}
              </p>
            </div>
          )}

          {showEmbedResumeHint && (
            <div className="cp-player-desktop-inline-note pointer-events-auto">
              <div className="cp-player-desktop-inline-note__row">
                <span className="cp-player-desktop-inline-note__eyebrow">Mốc xem lại</span>
                <span className="cp-player-desktop-inline-note__stamp">{formatDuration(rememberedEmbedResumeTime)}</span>
              </div>
              <div className="cp-player-desktop-inline-note__actions">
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
                  className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
                >
                  Sao chép mốc
                </button>
                <button
                  type="button"
                  onClick={() => setEmbedResumeHintDismissed(true)}
                  className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
                >
                  Ẩn
                </button>
              </div>
              {embedResumeMessage && <p className="mt-1 text-[11px] text-amber-50/85">{embedResumeMessage}</p>}
            </div>
          )}

          {renderDesktopControlRailActions()}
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
              <div className={`cp-player-mobile-meta ${isFullscreen ? "" : "cp-player-mobile-meta--inline"}`} data-player-control="true">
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
                  <span className="cp-player-mobile-meta__hint">{androidMovieTitle}</span>
                  <span className="cp-player-mobile-meta__title">{formatEpisodeLabel(episodeName)}</span>
                  {androidMetaHint && <span className="cp-player-mobile-meta__hint">{androidMetaHint}</span>}
                  {autoplayCountdown > 0 && androidNextEpisodeLabel && (
                    <span className="cp-player-mobile-meta__hint">Tiếp theo sau {autoplayCountdown}s: {androidNextEpisodeLabel}</span>
                  )}
                </div>
                {isFullscreen ? (
                  <div className="cp-player-mobile-topbar-actions">
                    {(currentServer || availableServers.length > 0) && (
                      <button
                        type="button"
                        onClick={() => openSidebarSheet()}
                        className="cp-player-mobile-topbutton cp-player-mobile-topbutton--label pointer-events-auto"
                        aria-label="Chọn tập"
                      >
                        <span>Tập</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => togglePlayerLock()}
                      className="cp-player-mobile-topbutton pointer-events-auto"
                      aria-label={isPlayerLocked ? "Mở khóa điều khiển" : "Khóa điều khiển"}
                    >
                      <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                        {isPlayerLocked ? <IconUnlock className="cp-player-svg-icon cp-player-svg-icon--md" /> : <IconLock className="cp-player-svg-icon cp-player-svg-icon--md" />}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => enterLandscapeFullscreen()}
                      className={`cp-player-mobile-topbutton pointer-events-auto ${isFullscreen && fullscreenOrientationMode === "landscape" ? "cp-player-mobile-topbutton--active" : ""}`}
                      aria-label="Xoay ngang màn hình"
                    >
                      <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                        <IconRotate className="cp-player-svg-icon cp-player-svg-icon--md" />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAspectMode()}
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
                    onClick={() => onToggleFullscreen()}
                    className="cp-player-mobile-topbutton pointer-events-auto"
                    aria-label="Toàn màn hình"
                  >
                    <span className="cp-player-mobile-topbutton__icon" aria-hidden="true">
                      <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--md" />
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
              <button type="button" onClick={() => togglePlayerLock()} className="cp-player-mobile-lockchip pointer-events-auto" aria-label="Mở khóa điều khiển">
                <span className="cp-player-mobile-lockchip__icon" aria-hidden="true"><IconUnlock className="cp-player-svg-icon cp-player-svg-icon--sm" /></span>
              </button>
            </div>
          )}
        </div>
      );
    }

    return renderDesktopPlayerOverlay();
  };

  const renderPlayerOptionsPanel = (options: { compact?: boolean } = {}) => {
    const compact = options.compact ?? false;

    return (
    <div className={`cp-soft-list ${compact ? "cp-soft-list--player-sheet" : ""}`}>
      {isAndroidCompact && (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Đang phát</p>
              <h3 className="mt-1 text-sm font-semibold text-white">{formatEpisodeLabel(episodeName)}</h3>
              <p className="mt-1 text-xs text-slate-400">{androidMovieTitle}</p>
            </div>
            <span className="text-[11px] text-slate-500">{Math.floor(progressPercent)}%</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {androidInfoChips.map((chip) => (
              <span key={chip} className="cp-chip">{chip}</span>
            ))}
          </div>
          {(downloadMessage || embedResumeMessage) && (
            <details className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
              <summary className="cursor-pointer list-none text-[11px] font-medium text-slate-400">Chi tiết phát</summary>
              <div className="mt-2 space-y-1 text-[11px] text-slate-400">
                {downloadMessage && <p>{downloadMessage}</p>}
                {embedResumeMessage && <p>{embedResumeMessage}</p>}
              </div>
            </details>
          )}
        </div>
      )}

      {availableServers.length > 0 && (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chọn tập / Server / Chất lượng</p>
            {currentServer && <span className="text-[11px] text-slate-500">{currentServer.items.length} tập</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {availableServers.map((server) => {
              const active = server.name === (currentServer?.name || "");
              return (
                <button
                  key={server.name}
                  type="button"
                  onClick={() => {
                    onChangeServer(server.name);
                    if (isAndroidCompact) closeSidebarSheet();
                  }}
                  aria-label={`Chọn ${server.name}`}
                  className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                >
                  {server.name}
                </button>
              );
            })}
          </div>
          {currentServer && (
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
          )}
          {playerKind === "hls" && qualityOptions.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => {
                  handleQualityChange(-1);
                  if (isAndroidCompact) closeSidebarSheet();
                }}
                className={`cp-btn text-xs ${selectedQualityLevel === -1 ? "cp-btn-primary" : "cp-btn-ghost"}`}
              >
                Tự động
              </button>
              {qualityOptions.map((quality, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    handleQualityChange(idx);
                    if (isAndroidCompact) closeSidebarSheet();
                  }}
                  className={`cp-btn text-xs ${selectedQualityLevel === idx ? "cp-btn-primary" : "cp-btn-ghost"}`}
                  title={quality.bitrate ? `${Math.ceil(quality.bitrate / 1024)} Kbps` : undefined}
                >
                  {quality.height}p
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!isAndroidCompact && playerKind === "hls" && qualityOptions.length > 1 && (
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

      {isAndroidCompact && (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Tải tập hiện tại</p>
            {currentOfflineItem?.status === "completed" && <span className="text-[11px] text-emerald-300">Đã tải</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {canOpenCurrentOfflineItem && (
              <button
                type="button"
                onClick={() => {
                  handleOpenDownloadedEpisode().catch(() => {
                    setDownloadBusy(false);
                  });
                }}
                disabled={downloadBusy}
                className="cp-btn cp-btn-primary text-xs"
              >
                {downloadBusy ? "Đang mở..." : "Mở file"}
              </button>
            )}
            {canDownloadCurrentEpisode && (
              <button
                type="button"
                onClick={() => {
                  handleDownloadCurrentEpisode().catch(() => {
                    setDownloadBusy(false);
                  });
                }}
                disabled={downloadBusy}
                className="cp-btn cp-btn-ghost text-xs"
              >
                {downloadBusy ? "Đang tải..." : "Tải tập này"}
              </button>
            )}
          </div>
          {downloadMessage && <p className="text-[11px] text-slate-400">{downloadMessage}</p>}
        </div>
      )}
    </div>
    );
  };

  const renderCompactSidebarSheet = () => (
    <div className={`cp-mobile-sheet-backdrop ${isFullscreen ? "cp-mobile-sheet-backdrop-player" : ""}`} role="presentation" onClick={() => closeSidebarSheet()}>
      <aside
        className={`cp-mobile-player-sheet ${isFullscreen ? "cp-mobile-player-sheet-fullscreen" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Tùy chọn phát"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cp-mobile-player-sheet__header">
          <div>
            <p className="cp-mobile-player-sheet__eyebrow">Tùy chọn phát</p>
            <h2 className="cp-mobile-player-sheet__title">{formatEpisodeLabel(episodeName)}</h2>
          </div>
          <button type="button" onClick={() => closeSidebarSheet()} className="cp-player-icon cp-player-icon--sheet-close" aria-label="Đóng tùy chọn phát">
            ×
          </button>
        </div>
        {renderPlayerOptionsPanel({ compact: true })}
      </aside>
    </div>
  );

  const renderDesktopSidebarOverlay = () => (
    <div className="cp-player-desktop-sheet-backdrop" role="presentation" onClick={() => closeSidebarSheet()}>
      <aside
        className="cp-player-desktop-sheet"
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
        {renderPlayerOptionsPanel({ compact: true })}
      </aside>
    </div>
  );

  return (
    <section className={`cp-player-page mx-auto w-full space-y-5 px-4 py-6 sm:px-8 ${isTheaterMode || isFullscreen || isDesktopLightsOff ? "max-w-none" : "max-w-7xl"} ${isDesktopLightsOff ? "cp-player-page-lights-off" : ""}`}>
      {!isFullscreen && !isAndroidCompact && !isLightsOff && (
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

      {isAndroidCompact && !isFullscreen && (
        <div className="cp-reveal" style={{ animationDelay: "35ms" }}>
          <div className="relative min-h-[12rem] overflow-hidden rounded-[1.6rem] border border-white/8 bg-[#131926]">
            {androidPosterUrl ? (
              <img src={androidPosterUrl} alt={androidMovieTitle} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-[#1b2130] text-[10px] text-slate-500">CyPhim</div>
            )}
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,6,10,0.12)_0%,rgba(4,6,10,0.38)_34%,rgba(4,6,10,0.84)_72%,rgba(4,6,10,0.96)_100%)]" />
            <div className="relative flex min-h-[12rem] flex-col justify-end p-4">
              <p className="cp-eyebrow text-[11px]">Now Playing</p>
              <h1 className="mt-1 line-clamp-2 max-w-[82%] text-xl font-semibold text-white">{androidMovieTitle}</h1>
              <p className="mt-1 text-sm font-medium text-slate-200">{formatEpisodeLabel(episodeName)}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {androidInfoChips.slice(0, 3).map((chip) => (
                  <span key={chip} className="cp-chip cp-chip--overlay">{chip}</span>
                ))}
                <span className="cp-chip cp-chip--overlay">{Math.floor(progressPercent)}%</span>
              </div>
              {androidNextEpisodeLabel && (
                <p className="mt-2 line-clamp-1 text-[11px] text-amber-200/90">
                  {autoplayCountdown > 0 ? `Tiếp theo ${autoplayCountdown}s: ${androidNextEpisodeLabel}` : `Tiếp theo: ${androidNextEpisodeLabel}`}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={`cp-player-layout ${isTheaterMode || isFullscreen ? "cp-player-layout-expanded" : ""}`}>
        <div className="cp-player-main space-y-4">
          {autoplayCountdown > 0 && !isLightsOff && (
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
            className={`cp-player-stage cp-player-shell ${isFullscreen ? "cp-player-shell-fullscreen" : ""} ${isFullscreen ? `cp-player-shell-fullscreen-${fullscreenOrientationMode}` : ""} ${isPlayerLocked ? "cp-player-shell-locked" : ""} ${isDesktopLightsOff ? "cp-player-stage-lights-off" : ""}`}
            onMouseEnter={() => handlePlayerPointerEnter()}
            onMouseLeave={() => handlePlayerPointerLeave()}
            onMouseMove={() => {
              if (!controlsVisible) revealControls();
            }}
            onTouchStart={() => {
              if (!isAndroidCompact) revealControls();
            }}
            onFocusCapture={() => {
              if (!isAndroidCompact) handlePlayerPointerEnter();
            }}
            onBlurCapture={(event) => {
              if (isAndroidCompact) return;
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                handlePlayerPointerLeave();
              }
            }}
          >
            {(resolvedM3u8Url || resolvedMpegtsUrl || resolvedMediaUrl) ? (
              <div className={`cp-player-media-frame cp-player-media-frame--aspect-${playerAspectMode}`}>
                <video
                  ref={videoRef}
                  className={`h-full w-full bg-black cp-player-video cp-player-video--aspect-${playerAspectMode}`}
                  autoPlay
                  playsInline
                  title={`Trình phát ${formatEpisodeLabel(episodeName)}`}
                  onClick={() => {
                    if (isAndroidTapOverlayEnabled) return;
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
                {isAndroidCompact && isFullscreen && sidebarOpen && renderCompactSidebarSheet()}
              </div>
            ) : resolvedEmbedUrl ? (
              <div className="cp-player-media-frame">
                {controlsVisible && (
                  <button
                    type="button"
                    className="cp-player-embed-dismiss"
                    onClick={() => hideControls()}
                    aria-label="Ẩn điều khiển phát"
                  />
                )}
                {isAndroidCompact ? (
                  <div className={`pointer-events-none absolute inset-x-0 top-0 z-10 p-3 transition-opacity ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
                    <div className="rounded-2xl bg-black/45 px-3 py-2 backdrop-blur">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-200">
                          <p className="font-semibold text-white">{formatEpisodeLabel(episodeName)}</p>
                          <p>Nguồn embed phát cơ bản trong app.</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button type="button" onClick={() => onToggleFullscreen()} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                            {isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
                          </button>
                          {isFullscreen && hasCompactOptionsSheet && (
                            <button type="button" onClick={() => openSidebarSheet()} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                              {compactOptionsLabel}
                            </button>
                          )}
                        </div>
                      </div>
                      {showEmbedResumeHint && (
                        <div className="pointer-events-auto mt-2 rounded-lg border border-amber-400/20 bg-amber-400/10 px-2.5 py-2 text-left">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-200">Mốc xem lại</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span className="rounded-full border border-amber-300/25 bg-black/25 px-2.5 py-0.5 text-[13px] font-bold text-white">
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
                              className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
                            >
                              Sao chép mốc
                            </button>
                            <button
                              type="button"
                              onClick={() => setEmbedResumeHintDismissed(true)}
                              className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
                            >
                              Ẩn
                            </button>
                          </div>
                          <p className="mt-1.5 text-[11px] leading-4 text-amber-50/85">
                            Hãy tua tay trong player nhúng tới mốc này.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                ) : renderDesktopPlayerOverlay({ embed: true })}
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
                {isAndroidCompact && isFullscreen && sidebarOpen && renderCompactSidebarSheet()}
              </div>
            ) : (
              <div className="cp-detail-section p-5 text-sm text-slate-300">Khu vực phát sẽ hiển thị tại đây khi có nguồn phát hợp lệ.</div>
            )}
            {!isAndroidCompact && isLightsOff && sidebarOpen && renderDesktopSidebarOverlay()}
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

        {isAndroidCompact && !isFullscreen && currentServer && currentServer.items.length > 0 && (
          <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "50ms" }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="cp-eyebrow">Chọn Tập</p>
                <p className="mt-1 text-xs text-slate-400">
                  {currentServer.name}
                  {currentEpisodeIndex >= 0 ? ` · Tập hiện tại ${currentEpisodeIndex + 1}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">{currentServer.items.length} tập</span>
                {shouldShowAllEpisodesEntry && (
                  <button type="button" onClick={() => openSidebarSheet()} className="cp-btn cp-btn-ghost px-3 py-1 text-[11px]">
                    Tất cả tập
                  </button>
                )}
              </div>
            </div>
            <div className="cp-episode-rail cp-episode-rail--static mt-3" role="list" aria-label="Danh sách tập chọn nhanh">
              {androidInlineEpisodeItems.map((ep, index) => {
                const active = (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName;
                const canPlay = ep.link_embed || ep.link_m3u8;
                const absoluteIndex = currentServer.items.findIndex((item) => item === ep);
                const label = formatEpisodeLabel(ep.name || `Tập ${absoluteIndex + 1}`);
                return canPlay ? (
                  <button
                    key={`${currentServer.name}-${ep.name}-${absoluteIndex}-inline`}
                    type="button"
                    onClick={() => jumpToEpisode(ep, currentServer.name)}
                    aria-label={`Phát ${label}`}
                    className={`cp-episode-rail__item ${active ? "cp-episode-rail__item--active" : ""}`}
                  >
                    {label}
                  </button>
                ) : (
                  <span key={`${currentServer.name}-${ep.name}-${absoluteIndex}-inline`} className="cp-episode-rail__item cp-episode-rail__item--disabled">
                    {label}
                  </span>
                );
              })}
            </div>
            {shouldShowAllEpisodesEntry && (
              <p className="mt-2 text-[11px] text-slate-500">
                Hiển thị nhanh quanh tập hiện tại. Mở <span className="text-slate-300">Tất cả tập</span> để chọn đủ danh sách dài.
              </p>
            )}
          </div>
        )}

        {isAndroidCompact && sidebarOpen && !isFullscreen && renderCompactSidebarSheet()}

        {!isAndroidCompact && sidebarOpen && !isFullscreen && !isLightsOff && (
          <aside className={`cp-player-sidebar p-4 ${isTheaterMode ? "cp-player-sidebar-compact" : ""}`}>
            {renderPlayerOptionsPanel()}
          </aside>
        )}
      </div>
    </section>
  );
}
