import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AndroidEpisodeRail } from "../features/player/components/AndroidEpisodeRail";
import { AndroidEmbedOverlay } from "../features/player/components/AndroidEmbedOverlay";
import { AndroidNowPlayingHero } from "../features/player/components/AndroidNowPlayingHero";
import { AndroidPlayerOverlay } from "../features/player/components/AndroidPlayerOverlay";
import { DesktopPlayerOverlay } from "../features/player/components/DesktopPlayerOverlay";
import { DesktopPlayerHeader } from "../features/player/components/DesktopPlayerHeader";
import { PlayerGestureHud } from "../features/player/components/PlayerGestureHud";
import { PlayerOptionsPanel } from "../features/player/components/PlayerOptionsPanel";
import { CompactPlayerOptionsSheet, DesktopPlayerOptionsSheet } from "../features/player/components/PlayerOptionsSheets";
import { PlayerSeekFlash } from "../features/player/components/PlayerSeekFlash";
import { PlayerAutoplayBanner } from "../features/player/components/PlayerAutoplayBanner";
import { createPosterThemeFallback, samplePosterThemeFromImage, type PosterTheme } from "../features/player/poster-theme";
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

function isVideoPlayerKind(kind: PlayerKind): boolean {
  return kind === "hls" || kind === "media" || kind === "mpegts";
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
  const [completedResumeMessage, setCompletedResumeMessage] = useState("");
  const [posterTheme, setPosterTheme] = useState<PosterTheme | null>(null);
  const completedResumePromptKeyRef = useRef("");
  const routeState = useMemo(() => createPlaybackRouteState(searchParams), [searchParams]);
  const {
    state: {
      startupIssue,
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
      handlePlayerPointerEnter,
      handlePlayerPointerLeave,
      handleGesturePointerDown,
      handleGesturePointerMove,
      finishMobileGesture,
      cancelMobileGesture,
      togglePlayerLock,
      toggleAspectMode,
      handleQualityChange,
      onSeekChange,
      beginSliderSeek,
      finishSliderSeek,
      clearAutoplay,
      onChangeServer,
      onChangeSourcePreference,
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
    preferNativeDirectPlayback: false,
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
  const currentDownloadId = `${movieSlug}_${episodeSlug || formattedEpisodeName}`;
  const currentOfflineItem = offlineDownloads.find((item) => item.id === currentDownloadId);
  const canOpenCurrentOfflineItem = currentOfflineItem
    ? isAndroidDevice
      ? currentOfflineItem.status === "completed" && !needsOfflineRemuxRedownload(currentOfflineItem)
      : canOpenOfflineItemExternally(currentOfflineItem)
    : false;
  const rememberedEmbedResumeTime = Math.max(routeState.resumeAt || 0, playbackTime || 0);
  const showEmbedResumeHint = playerKind === "embed" && rememberedEmbedResumeTime > 0 && !embedResumeHintDismissed;
  const detailHref = movieSlug && movieSlug !== "unknown" ? `/phim/${movieSlug}` : "/";
  const androidBackLabel = isFullscreen ? "Thoát toàn màn hình" : "Quay lại";
  const androidMetaHint = [currentSourceLabel, resolvedServerName || routeState.serverName].filter(Boolean).join(" · ");
  const androidMovieTitle = routeState.movieName || movieSlug || "CyPhim";
  const androidPosterUrl = routeState.posterUrl || "";
  const fallbackPosterTheme = useMemo(() => (
    androidPosterUrl ? createPosterThemeFallback(androidPosterUrl) : null
  ), [androidPosterUrl]);
  const playerPageStyle = useMemo<CSSProperties | undefined>(() => {
    const theme = posterTheme || fallbackPosterTheme;
    if (isAndroidCompact || !theme) return undefined;
    return {
      ["--cp-player-poster-accent" as string]: theme.accent,
      ["--cp-player-poster-soft" as string]: theme.soft,
      ["--cp-player-poster-rgb" as string]: theme.rgb,
    };
  }, [fallbackPosterTheme, isAndroidCompact, posterTheme]);
  const isDesktopLightsOff = !isAndroidCompact && isLightsOff;
  const isDesktopPlayerExpanded = !isAndroidCompact && (isFullscreen || isLightsOff || isTheaterMode);
  const androidInfoChips = [
    resolvedServerName || routeState.serverName,
    currentSourceLabel,
    currentQualityLabel !== "auto" ? currentQualityLabel : "Tự động",
  ].filter(Boolean);
  const useUnifiedGestureHud = isAndroidCompact && isFullscreen && isInlineVideoSurface;
  const isTransientPlaybackRecoveryMessage = Boolean(
    playerError &&
    (
      playerError.includes("Đường truyền tạm chậm") ||
      playerError.includes("Tín hiệu video bị gián đoạn")
    )
  );
  const shouldShowPlayerError = Boolean(playerError && !isTransientPlaybackRecoveryMessage);
  const isDesktopTheaterMode = !isAndroidCompact && isTheaterMode && !isFullscreen && !isDesktopLightsOff;
  const currentEpisodeIndex = useMemo(() => {
    if (!currentServer) return -1;
    return currentServer.items.findIndex((ep) => (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName);
  }, [currentServer, episodeName, episodeSlug]);
  const completedResumeNextEpisode = useMemo(() => {
    if (!currentServer || currentEpisodeIndex < 0) return null;
    const candidate = currentServer.items[currentEpisodeIndex + 1];
    if (!candidate || (!candidate.link_embed && !candidate.link_m3u8)) return null;
    return candidate;
  }, [currentEpisodeIndex, currentServer]);
  const nextPlayableEpisode = nextEpisode ?? completedResumeNextEpisode;
  const androidNextEpisodeLabel = nextPlayableEpisode ? formatEpisodeLabel(nextPlayableEpisode.name || "Tập tiếp theo") : "";
  const shouldShowAllEpisodesEntry = Boolean(currentServer && currentServer.items.length > 18);
  const hasStartupRecoveryIssue = startupIssue === "resume-timeout";

  useEffect(() => {
    const sync = () => setOfflineDownloads(getOfflineDownloads());
    sync();
    return onOfflineDownloadsUpdated(sync);
  }, []);

  useEffect(() => {
    if (!isDesktopTheaterMode) return;
    const timer = window.setTimeout(() => {
      playerContainerRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "nearest",
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isDesktopTheaterMode, playerContainerRef]);

  useEffect(() => {
    if (isAndroidCompact || !androidPosterUrl || !fallbackPosterTheme) {
      setPosterTheme(null);
      return;
    }

    let cancelled = false;
    setPosterTheme(fallbackPosterTheme);
    samplePosterThemeFromImage(androidPosterUrl).then((theme) => {
      if (!cancelled && theme) {
        setPosterTheme(theme);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [androidPosterUrl, fallbackPosterTheme, isAndroidCompact]);

  useEffect(() => {
    if (isAndroidCompact) return;
    window.addEventListener("resize", syncPlayerViewport);
    return () => {
      window.removeEventListener("resize", syncPlayerViewport);
    };
  }, [isAndroidCompact, syncPlayerViewport]);

  useEffect(() => {
    setEmbedResumeHintDismissed(false);
    setEmbedResumeMessage("");
    setCompletedResumeMessage("");
  }, [movieSlug, episodeName, episodeSlug]);

  useEffect(() => {
    if (!routeState.completedResume || !currentServer || currentEpisodeIndex < 0) return;
    const promptKey = `${movieSlug}__${episodeSlug || episodeName}__completed`;
    if (completedResumePromptKeyRef.current === promptKey) return;
    completedResumePromptKeyRef.current = promptKey;

    const next = new URLSearchParams(searchParams);
    next.delete("completed");

    if (!completedResumeNextEpisode) {
      setSearchParams(next, { replace: true });
      setCompletedResumeMessage("Tập này đã hoàn thành. Đang phát lại từ đầu vì chưa có tập tiếp theo.");
      return;
    }

    const shouldOpenNext = window.confirm(
      `Bạn đã xem xong ${formatEpisodeLabel(episodeName)}. Muốn mở ${formatEpisodeLabel(completedResumeNextEpisode.name)} thay vì xem lại từ đầu không?`
    );
    if (shouldOpenNext) {
      jumpToEpisode(completedResumeNextEpisode, currentServer.name);
      return;
    }

    setSearchParams(next, { replace: true });
    setCompletedResumeMessage("Tập này đã hoàn thành. Đang phát lại từ đầu theo lựa chọn của bạn.");
  }, [
    completedResumeNextEpisode,
    currentEpisodeIndex,
    currentServer,
    episodeName,
    episodeSlug,
    jumpToEpisode,
    movieSlug,
    routeState.completedResume,
    searchParams,
    setSearchParams,
  ]);

  const clearPlaybackRecoveryUi = useCallback(() => {
    setCompletedResumeMessage("");
    setEmbedResumeMessage("");
    setEmbedResumeHintDismissed(false);
  }, []);

  const handleRestartCurrentEpisode = useCallback(() => {
    clearPlaybackRecoveryUi();
    const next = new URLSearchParams(searchParams);
    next.set("resumeAt", "0");
    next.delete("resumeMode");
    next.delete("completed");
    next.delete("retryAt");
    setSearchParams(next, { replace: true });
  }, [clearPlaybackRecoveryUi, searchParams, setSearchParams]);

  const handleRetryCurrentEpisode = useCallback(() => {
    clearPlaybackRecoveryUi();
    const next = new URLSearchParams(searchParams);
    next.set("retryAt", String(Date.now()));
    setSearchParams(next, { replace: true });
  }, [clearPlaybackRecoveryUi, searchParams, setSearchParams]);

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
      if (isAndroidDevice) {
        const playable = await mediaRuntime.openOfflineItemById(currentOfflineItem.id);
        const params = new URLSearchParams({
          movieSlug: playable.movieSlug,
          movieName: playable.movieName,
          episodeName: playable.episodeName,
          posterUrl: playable.posterUrl || "",
        });
        if (playable.streamKind === "hls") {
          params.set("m3u8Url", playable.streamUrl);
        } else if (playable.streamKind === "mpegts") {
          params.set("mpegtsUrl", playable.streamUrl);
        } else {
          params.set("mediaUrl", playable.streamUrl);
        }
        navigate(`/player?${params.toString()}`);
      } else {
        await mediaRuntime.openOfflineItemExternallyById(currentOfflineItem.id);
      }
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : "Không thể mở file đã tải.");
    } finally {
      setDownloadBusy(false);
    }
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

  const handleNextEpisode = useCallback(() => {
    if (!nextPlayableEpisode || !currentServer) return;
    clearAutoplay();
    jumpToEpisode(nextPlayableEpisode, currentServer.name);
  }, [clearAutoplay, currentServer, jumpToEpisode, nextPlayableEpisode]);

  const renderDesktopPlayerOverlay = (options: { embed?: boolean } = {}) => {
    const isEmbed = options.embed ?? false;
    return (
      <DesktopPlayerOverlay
        isEmbed={isEmbed}
        controlsVisible={controlsVisible}
        isDesktopPlayerExpanded={isDesktopPlayerExpanded}
        movieTitle={androidMovieTitle}
        episodeName={episodeName}
        metaHint={androidMetaHint}
        autoplayCountdown={autoplayCountdown}
        nextEpisodeLabel={androidNextEpisodeLabel}
        onNextEpisode={nextPlayableEpisode ? handleNextEpisode : undefined}
        isPlaying={isPlaying}
        playbackTime={playbackTime}
        playbackDuration={playbackDuration}
        playbackDurationLabel={playbackDurationLabel}
        progressTrackStyle={progressTrackStyle}
        showEmbedResumeHint={showEmbedResumeHint}
        rememberedEmbedResumeTime={rememberedEmbedResumeTime}
        embedResumeMessage={embedResumeMessage}
        sidebarOpen={sidebarOpen}
        isFullscreen={isFullscreen}
        isLightsOff={isLightsOff}
        isTheaterMode={isTheaterMode}
        onSeekBy={seekBy}
        onTogglePlayPause={togglePlayPause}
        onSeekChange={onSeekChange}
        onBeginSliderSeek={beginSliderSeek}
        onFinishSliderSeek={finishSliderSeek}
        onSetEmbedResumeMessage={setEmbedResumeMessage}
        onDismissEmbedResumeHint={() => setEmbedResumeHintDismissed(true)}
        onToggleSidebar={toggleDesktopSidebar}
        onToggleFullscreen={onToggleFullscreen}
        onToggleLightsOff={toggleDesktopLightsOff}
        onToggleTheaterMode={() => setIsTheaterMode((prev) => !prev)}
      />
    );
  };

  const renderVideoControls = () => {
    if (!isInlineVideoSurface) return null;

    if (isAndroidCompact) {
      return (
        <AndroidPlayerOverlay
          controlsVisible={controlsVisible}
          isPlayerLocked={isPlayerLocked}
          isFullscreen={isFullscreen}
          fullscreenOrientationMode={fullscreenOrientationMode}
          androidBackLabel={androidBackLabel}
          movieTitle={androidMovieTitle}
          episodeName={episodeName}
          metaHint={androidMetaHint}
          autoplayCountdown={autoplayCountdown}
          nextEpisodeLabel={androidNextEpisodeLabel}
          onNextEpisode={nextPlayableEpisode ? handleNextEpisode : undefined}
          availableServers={availableServers}
          currentServer={currentServer}
          showCenterTransport={showAndroidCenterTransport}
          isPlaying={isPlaying}
          playbackTime={playbackTime}
          playbackDuration={playbackDuration}
          playbackDurationLabel={playbackDurationLabel}
          progressTrackStyle={progressTrackStyle}
          aspectModeLabel={aspectModeLabel}
          onBack={handleAndroidBack}
          onOpenSidebarSheet={openSidebarSheet}
          onTogglePlayerLock={togglePlayerLock}
          onToggleAspectMode={toggleAspectMode}
          onToggleFullscreen={onToggleFullscreen}
          onSeekBy={seekBy}
          onTogglePlayPause={togglePlayPause}
          onSeekChange={onSeekChange}
          onBeginSliderSeek={beginSliderSeek}
          onFinishSliderSeek={finishSliderSeek}
        />
      );
    }

    return renderDesktopPlayerOverlay();
  };

  const renderPlayerOptionsPanel = (options: { compact?: boolean } = {}) => {
    return (
      <PlayerOptionsPanel
        compact={options.compact}
        isAndroidCompact={isAndroidCompact}
        episodeName={episodeName}
        episodeSlug={episodeSlug}
        movieTitle={androidMovieTitle}
        progressPercent={progressPercent}
        infoChips={androidInfoChips}
        downloadMessage={downloadMessage}
        embedResumeMessage={embedResumeMessage}
        availableServers={availableServers}
        currentServer={currentServer}
        playerKind={playerKind}
        qualityOptions={qualityOptions}
        selectedQualityLevel={selectedQualityLevel}
        downloadBusy={downloadBusy}
        currentOfflineCompleted={currentOfflineItem?.status === "completed"}
        canOpenCurrentOfflineItem={canOpenCurrentOfflineItem}
        canDownloadCurrentEpisode={canDownloadCurrentEpisode}
        onChangeServer={onChangeServer}
        onChangeSourcePreference={onChangeSourcePreference}
        onJumpToEpisode={jumpToEpisode}
        onQualityChange={handleQualityChange}
        onCloseSheet={closeSidebarSheet}
        onOpenDownloadedEpisode={() => {
          handleOpenDownloadedEpisode().catch(() => {
            setDownloadBusy(false);
          });
        }}
        onDownloadCurrentEpisode={() => {
          handleDownloadCurrentEpisode().catch(() => {
            setDownloadBusy(false);
          });
        }}
      />
    );
  };

  const renderCompactSidebarSheet = () => (
    <CompactPlayerOptionsSheet
      isFullscreen={isFullscreen}
      episodeName={episodeName}
      onClose={closeSidebarSheet}
    >
      {renderPlayerOptionsPanel({ compact: true })}
    </CompactPlayerOptionsSheet>
  );

  const renderDesktopSidebarOverlay = () => (
    <DesktopPlayerOptionsSheet episodeName={episodeName} onClose={closeSidebarSheet}>
      {renderPlayerOptionsPanel({ compact: true })}
    </DesktopPlayerOptionsSheet>
  );

  return (
    <section
      className={`cp-player-page ${isAndroidCompact ? "cp-player-page--android" : "cp-player-page--desktop"} ${playerPageStyle ? "cp-player-page--poster-theme" : ""} mx-auto w-full space-y-5 px-4 py-6 sm:px-8 ${isTheaterMode || isFullscreen || isDesktopLightsOff ? "max-w-none" : "max-w-7xl"} ${isDesktopLightsOff ? "cp-player-page-lights-off" : ""} ${isDesktopTheaterMode ? "cp-player-page-theater" : ""}`}
      style={playerPageStyle}
    >
      {!isFullscreen && !isAndroidCompact && !isLightsOff && !isTheaterMode && (
        <DesktopPlayerHeader
          episodeName={episodeName}
          detailHref={detailHref}
          downloadMessage={downloadMessage}
          embedResumeMessage={embedResumeMessage}
          downloadBusy={downloadBusy}
          canDownloadCurrentEpisode={canDownloadCurrentEpisode}
          canOpenCurrentOfflineItem={canOpenCurrentOfflineItem}
          needsCurrentOfflineRemux={Boolean(currentOfflineItem?.status === "completed" && needsOfflineRemuxRedownload(currentOfflineItem))}
          sidebarOpen={sidebarOpen}
          onDownloadCurrentEpisode={() => {
            handleDownloadCurrentEpisode().catch(() => {
              setDownloadBusy(false);
            });
          }}
          onOpenDownloadedEpisode={() => {
            handleOpenDownloadedEpisode().catch(() => {
              setDownloadBusy(false);
            });
          }}
          onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        />
      )}

      {hasStartupRecoveryIssue && (
        <div className="cp-control-slab text-sm text-slate-300">
          <p className="font-medium text-white">Khôi phục vị trí xem bị kẹt.</p>
          <p className="mt-1">Nguồn phát không thể bắt đầu tại mốc resume hiện tại. Bạn có thể phát từ đầu, thử nạp lại nguồn, hoặc quay về trang chi tiết để đổi server.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="cp-btn cp-btn-primary text-xs" onClick={handleRestartCurrentEpisode}>
              Phát từ đầu
            </button>
            <button type="button" className="cp-btn cp-btn-secondary text-xs" onClick={handleRetryCurrentEpisode}>
              Thử nạp lại
            </button>
            <Link to={detailHref} className="cp-btn cp-btn-ghost text-xs">
              Mở trang chi tiết
            </Link>
          </div>
        </div>
      )}
      {shouldShowPlayerError && <div className="cp-error">{playerError}</div>}
      {completedResumeMessage && (
        <div className="cp-control-slab text-sm text-slate-300">{completedResumeMessage}</div>
      )}

      {isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMpegtsUrl && !resolvedMediaUrl && (
        <div className="cp-control-slab text-sm text-slate-300">Đang tải nguồn phát cho tập này...</div>
      )}

      {!isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMpegtsUrl && !resolvedMediaUrl && (
        <div className="cp-error">Không tìm thấy nguồn phát cho tập này. Bạn có thể quay lại trang chi tiết để đổi server hoặc tập khác.</div>
      )}

      {isAndroidCompact && !isFullscreen && (
        <AndroidNowPlayingHero
          posterUrl={androidPosterUrl}
          movieTitle={androidMovieTitle}
          episodeName={episodeName}
          detailHref={detailHref}
          infoChips={androidInfoChips}
          progressPercent={progressPercent}
          nextEpisodeLabel={androidNextEpisodeLabel}
          autoplayCountdown={autoplayCountdown}
          downloadBusy={downloadBusy}
          currentOfflineCompleted={currentOfflineItem?.status === "completed"}
          canOpenCurrentOfflineItem={canOpenCurrentOfflineItem}
          canDownloadCurrentEpisode={canDownloadCurrentEpisode}
          onOpenDownloadedEpisode={() => {
            handleOpenDownloadedEpisode().catch(() => {
              setDownloadBusy(false);
            });
          }}
          onDownloadCurrentEpisode={() => {
            handleDownloadCurrentEpisode().catch(() => {
              setDownloadBusy(false);
            });
          }}
        />
      )}

      <div className={`cp-player-layout ${isAndroidCompact ? "cp-player-layout--android" : "cp-player-layout--desktop"} ${isTheaterMode || isFullscreen ? "cp-player-layout-expanded" : ""}`}>
        <div className={`cp-player-main ${isAndroidCompact ? "cp-player-main--android" : "cp-player-main--desktop"} space-y-4`}>
          {!isLightsOff && (
            <PlayerAutoplayBanner
              countdown={autoplayCountdown}
              nextEpisodeLabel={androidNextEpisodeLabel}
              progressPercent={autoplayProgressPercent}
              onCancel={clearAutoplay}
            />
          )}

          <div
            ref={playerContainerRef}
            className={`cp-player-stage cp-player-shell ${isAndroidCompact ? "cp-player-stage--android" : ""} ${isFullscreen ? "cp-player-shell-fullscreen" : ""} ${isFullscreen ? `cp-player-shell-fullscreen-${fullscreenOrientationMode}` : ""} ${isPlayerLocked ? "cp-player-shell-locked" : ""} ${isDesktopLightsOff ? "cp-player-stage-lights-off" : ""}`}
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
                {isAndroidCompact && <PlayerSeekFlash seekFlash={seekFlash} />}
                <PlayerGestureHud gestureHud={gestureHud} useUnifiedGestureHud={useUnifiedGestureHud} />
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
                  <AndroidEmbedOverlay
                    controlsVisible={controlsVisible}
                    episodeName={episodeName}
                    isFullscreen={isFullscreen}
                    hasCompactOptionsSheet={hasCompactOptionsSheet}
                    compactOptionsLabel={compactOptionsLabel}
                    showEmbedResumeHint={showEmbedResumeHint}
                    rememberedEmbedResumeTime={rememberedEmbedResumeTime}
                    onToggleFullscreen={onToggleFullscreen}
                    onOpenSidebarSheet={openSidebarSheet}
                    onSetEmbedResumeMessage={setEmbedResumeMessage}
                    onDismissEmbedResumeHint={() => setEmbedResumeHintDismissed(true)}
                  />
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
          <AndroidEpisodeRail
            serverName={currentServer.name}
            totalEpisodes={currentServer.items.length}
            currentEpisodeIndex={currentEpisodeIndex}
            currentEpisodeName={episodeName}
            currentEpisodeSlug={episodeSlug}
            episodes={currentServer.items}
            shouldShowAllEpisodesEntry={shouldShowAllEpisodesEntry}
            onOpenAllEpisodes={openSidebarSheet}
            onJumpToEpisode={jumpToEpisode}
          />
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
