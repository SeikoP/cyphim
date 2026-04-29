import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { mediaRuntime } from "../../runtime";
import { buildPlaybackRecoveryKey, registerPlaybackFailure } from "../../runtime/recovery/playback-recovery";
import { markEpisodeAsSeen } from "../../runtime/content/episode-tracker";
import { cloudGetLatestWatchHistoryEntry } from "../../services/cloud";
import { decodeUnicode, getMovieDetail } from "../../services/api";
import { findContinueWatchingItem, type ContinueWatchingItem } from "../../services/library";
import { normalizeAvailableServers, pickEpisodeForServer, resolveServerSelection, tryEnterPlayerFullscreen, type FullscreenVideoLike } from "../player-playback";
import { getPlayerHotkeyAction } from "../player-hotkeys";
import { createPlaybackProgressWriter } from "./progress-writer";
import { getAutoplayProgressPercent, resolveAutoplayCountdownSeconds, resolveResumeSeed, shouldResolveStoredResume } from "./preferences";
import { getPlaybackPlatformProfile } from "./platform-policy";
import { createResumeController } from "./resume-controller";
import { createSessionStore, useSessionStoreValue } from "./session-store";
import { attachDirectMediaSource, attachHlsJsSource, attachMpegTsSource, attachNativeHlsSource } from "./source-adapters";
import type { MobileGestureHud, PlaybackRuntimeState, PlaybackSourceAttachment, PlayerAspectMode, QualityOption, TapZone } from "./types";
import { clampNumber, getScreenOrientationControls, getTapZone, isAndroidCompactRuntime, isVideoPlayerKind, resolveFullscreenOrientationModeFromEnvironment, type PlaybackRouteState } from "./utils";
import type { AppRuntimeStatus } from "../../runtime/status/runtime-status";
import type { EpisodeItem } from "../../types/movie";

interface UsePlaybackRuntimeOptions {
  routeState: PlaybackRouteState;
  searchParams: URLSearchParams;
  setSearchParams: (nextParams: URLSearchParams, options?: { replace?: boolean }) => void;
  runtimeStatus: AppRuntimeStatus | null;
  settings: {
    volume: number;
    autoplay: boolean;
    resume_behavior: "auto" | "restart";
    autoplay_countdown_seconds: number;
    quality?: string;
    subtitle_lang?: string;
  };
  updateVolume: (value: number) => Promise<void> | void;
}

type FullscreenOrientationMode = "landscape" | "portrait";
type MobileGestureMode = "none" | "seek" | "volume" | "brightness";

const createInitialState = (routeState: PlaybackRouteState, isAndroidCompact: boolean, initialResumeAt = routeState.resumeAt): PlaybackRuntimeState => ({
  phase: "idle",
  startupIssue: null,
  playerError: null,
  resolvedEmbedUrl: routeState.embedUrl,
  resolvedM3u8Url: routeState.m3u8Url,
  resolvedMpegtsUrl: routeState.mpegtsUrl,
  resolvedMediaUrl: routeState.mediaUrl,
  isResolvingSource: false,
  availableServers: [],
  resolvedServerName: routeState.serverName,
  autoplayCountdown: 0,
  nextEpisode: null,
  playerKind: "none",
  playbackSurface: "none",
  qualityOptions: [],
  selectedQualityLevel: -1,
  sidebarOpen: !isAndroidCompact,
  isTheaterMode: isAndroidCompact,
  isLightsOff: false,
  isFullscreen: false,
  fullscreenOrientationMode: "landscape",
  isAutoRotateEnabled: false,
  playerAspectMode: "contain",
  controlsVisible: true,
  isPointerInsidePlayer: false,
  isPlayerLocked: false,
  isCompactControlMenuOpen: false,
  isPlaying: true,
  playbackTime: initialResumeAt > 0 ? initialResumeAt : 0,
  playbackDuration: 0,
  isSeekingSlider: false,
  brightnessLevel: 1,
  sleepTimerMinutes: 0,
  sleepTimerRemainingSeconds: 0,
  gestureHud: null,
  seekFlash: null,
});

function resolveOrientationModeFromScreen(): FullscreenOrientationMode {
  const orientation = getScreenOrientationControls();
  return resolveFullscreenOrientationModeFromEnvironment({
    orientationType: orientation?.type ?? null,
  });
}

export function usePlaybackRuntime(options: UsePlaybackRuntimeOptions) {
  const { routeState, searchParams, setSearchParams, runtimeStatus, settings, updateVolume } = options;
  const isAndroidCompact = isAndroidCompactRuntime(runtimeStatus);
  const platformProfile = useMemo(() => getPlaybackPlatformProfile(isAndroidCompact), [isAndroidCompact]);
  const resumeSeed = useMemo(() => resolveResumeSeed(routeState.resumeAt, settings.resume_behavior), [routeState.resumeAt, settings.resume_behavior]);
  const autoplayCountdownSeconds = useMemo(
    () => resolveAutoplayCountdownSeconds(settings.autoplay_countdown_seconds),
    [settings.autoplay_countdown_seconds]
  );
  const [store] = useState(() => createSessionStore<PlaybackRuntimeState>(createInitialState(routeState, isAndroidCompact, resumeSeed)));
  const state = useSessionStoreValue(store);

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const gestureHudTimerRef = useRef<number | null>(null);
  const seekFlashTimerRef = useRef<number | null>(null);
  const viewportSyncFrameRef = useRef<number | null>(null);
  const playbackAttachmentRef = useRef<PlaybackSourceAttachment | null>(null);
  const attachSessionRef = useRef(0);
  const startupPlayRequestRef = useRef<(() => Promise<void> | void) | null>(null);
  const wasFullscreenRef = useRef(false);
  const preferredFullscreenOrientationRef = useRef<FullscreenOrientationMode | null>(null);
  const postFullscreenExitOrientationRef = useRef<FullscreenOrientationMode | null>(null);
  const pendingFullscreenReentryRef = useRef(false);
  const fullscreenReentryAttemptRef = useRef(0);
  const switchedServerKeysRef = useRef<Set<string>>(new Set());
  const mobileGestureRef = useRef<{
    active: boolean;
    pointerId: number;
    allowDrag: boolean;
    mode: MobileGestureMode;
    startX: number;
    startY: number;
    startTime: number;
    startVolume: number;
    startBrightness: number;
    latestPreviewTime: number;
    latestVolume: number;
    latestBrightness: number;
    moved: boolean;
    side: "left" | "right";
  } | null>(null);
  const lastTapRef = useRef<{ at: number; zone: TapZone; x: number; y: number } | null>(null);
  const seekConfirmRef = useRef<{ delta: number; at: number } | null>(null);
  const resumeController = useMemo(() => createResumeController(), []);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const setSessionState = useCallback((patch: Partial<PlaybackRuntimeState> | ((current: PlaybackRuntimeState) => Partial<PlaybackRuntimeState>)) => {
    store.setState(patch);
  }, [store]);

  const recoveryKey = useMemo(
    () => buildPlaybackRecoveryKey(routeState.movieSlug, routeState.episodeName, state.resolvedServerName || routeState.serverName),
    [routeState.episodeName, routeState.movieSlug, routeState.serverName, state.resolvedServerName]
  );

  const currentServer = useMemo(() => {
    if (!state.availableServers.length) return undefined;
    return state.availableServers.find((server) => server.name === state.resolvedServerName) || state.availableServers[0];
  }, [state.availableServers, state.resolvedServerName]);

  const currentQualityLabel = useMemo(() => {
    const quality = state.selectedQualityLevel >= 0 ? state.qualityOptions[state.selectedQualityLevel] : undefined;
    if (quality?.height) return `${quality.height}p`;
    return settings.quality || "auto";
  }, [settings.quality, state.qualityOptions, state.selectedQualityLevel]);

  const currentSourceLabel = useMemo(() => {
    if (state.playerKind === "hls") return "M3U8";
    if (state.playerKind === "mpegts") return "MPEG-TS";
    if (state.playerKind === "embed") return "Embed";
    if (state.playerKind === "media") return "Media";
    return "Chưa có";
  }, [state.playerKind]);

  const hasCompactPlaybackSheet = isAndroidCompact && isVideoPlayerKind(state.playerKind);
  const hasCompactOptionsSheet = isAndroidCompact && (
    hasCompactPlaybackSheet ||
    state.availableServers.length > 0 ||
    (state.playerKind === "hls" && state.qualityOptions.length > 1)
  );
  const compactOptionsLabel = hasCompactPlaybackSheet
    ? "Tùy chọn phát"
    : state.availableServers.length > 0
      ? "Tập và server"
      : "Tùy chọn";
  const aspectModeLabel = useMemo(() => {
    if (state.playerAspectMode === "cover") return "Lấp đầy";
    if (state.playerAspectMode === "fill") return "Kéo giãn";
    return "Vừa khung";
  }, [state.playerAspectMode]);
  const getFullscreenAspectMode = useCallback((mode: FullscreenOrientationMode): PlayerAspectMode => {
    return mode === "portrait"
      ? platformProfile.fullscreenAspectModePortrait
      : platformProfile.fullscreenAspectModeLandscape;
  }, [platformProfile.fullscreenAspectModeLandscape, platformProfile.fullscreenAspectModePortrait]);

  const clearControlsTimer = useCallback(() => {
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  }, []);

  const clearGestureHudTimer = useCallback(() => {
    if (gestureHudTimerRef.current !== null) {
      window.clearTimeout(gestureHudTimerRef.current);
      gestureHudTimerRef.current = null;
    }
  }, []);

  const clearSeekFlashTimer = useCallback(() => {
    if (seekFlashTimerRef.current !== null) {
      window.clearTimeout(seekFlashTimerRef.current);
      seekFlashTimerRef.current = null;
    }
  }, []);

  const syncVisualState = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setSessionState({
      playbackTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
      playbackDuration: Number.isFinite(video.duration) ? video.duration : 0,
      isPlaying: !video.paused && !video.ended,
    });
  }, [setSessionState]);

  const clearPendingResume = useCallback(() => {
    resumeController.clearPendingResume();
  }, [resumeController]);

  const applyResumePosition = useCallback((video: HTMLVideoElement | null) => {
    resumeController.applyToVideo(video, (playbackTime) => {
      setSessionState({ playbackTime, phase: "awaiting-resume" });
    });
  }, [resumeController, setSessionState]);

  const tryStartPlaybackAfterResume = useCallback((video: HTMLVideoElement | null, playFn?: () => Promise<void> | void, force = false): boolean => {
    if (!video) return false;

    applyResumePosition(video);
    syncVisualState();

    if (!force && resumeController.getPendingResume() > 0) {
      return false;
    }

    if (force && resumeController.getPendingResume() > 0) {
      setSessionState({ startupIssue: "resume-timeout" });
      clearPendingResume();
    }

    const playbackRequest = playFn ? playFn() : video.play();
    if (playbackRequest && typeof (playbackRequest as Promise<void>).catch === "function") {
      void (playbackRequest as Promise<void>).catch(() => {});
    }
    setSessionState({ phase: "ready" });
    startupPlayRequestRef.current = null;
    return true;
  }, [applyResumePosition, clearPendingResume, resumeController, setSessionState, syncVisualState]);

  const syncPlayerViewport = useCallback(() => {
    if (typeof window === "undefined") return;
    if (viewportSyncFrameRef.current !== null) {
      window.cancelAnimationFrame(viewportSyncFrameRef.current);
      viewportSyncFrameRef.current = null;
    }

    viewportSyncFrameRef.current = window.requestAnimationFrame(() => {
      viewportSyncFrameRef.current = window.requestAnimationFrame(() => {
        viewportSyncFrameRef.current = null;
        const playerContainer = playerContainerRef.current;
        if (playerContainer) {
          playerContainer.style.setProperty("--cp-player-viewport-height", `${window.innerHeight}px`);
          playerContainer.style.setProperty("--cp-player-viewport-width", `${window.innerWidth}px`);
        }
        syncVisualState();
      });
    });
  }, [syncVisualState]);

  const scheduleControlsHide = useCallback((overrides?: Partial<PlaybackRuntimeState>) => {
    clearControlsTimer();
    const current = {
      ...stateRef.current,
      ...(overrides ?? {}),
    };
    if (!isAndroidCompact && current.isPointerInsidePlayer && !current.isPlayerLocked) {
      if (!current.controlsVisible) {
        setSessionState({ controlsVisible: true });
      }
      return;
    }
    const shouldAutoHideEmbedControls = current.playerKind === "embed";
    const shouldAutoHideVideoControls = isVideoPlayerKind(current.playerKind) && !current.isSeekingSlider;
    const shouldKeepVisibleForPanel = current.isCompactControlMenuOpen || (isAndroidCompact && current.sidebarOpen);
    if ((!shouldAutoHideEmbedControls && !shouldAutoHideVideoControls) || shouldKeepVisibleForPanel) {
      if (!current.controlsVisible) {
        setSessionState({ controlsVisible: true });
      }
      return;
    }
    if (current.isPlayerLocked) {
      if (current.controlsVisible) {
        setSessionState({ controlsVisible: false });
      }
      return;
    }

    hideControlsTimerRef.current = window.setTimeout(() => {
      setSessionState({ controlsVisible: false });
    }, platformProfile.autoHideDelayMs);
  }, [clearControlsTimer, isAndroidCompact, platformProfile.autoHideDelayMs, setSessionState]);

  const revealControls = useCallback(() => {
    setSessionState({ controlsVisible: true });
    scheduleControlsHide();
  }, [scheduleControlsHide, setSessionState]);

  const hideControls = useCallback(() => {
    clearControlsTimer();
    setSessionState({ controlsVisible: false });
  }, [clearControlsTimer, setSessionState]);

  const handlePlayerPointerEnter = useCallback(() => {
    if (isAndroidCompact) return;
    clearControlsTimer();
    setSessionState({
      controlsVisible: true,
      isPointerInsidePlayer: true,
    });
  }, [clearControlsTimer, isAndroidCompact, setSessionState]);

  const handlePlayerPointerLeave = useCallback(() => {
    if (isAndroidCompact) return;
    setSessionState({ isPointerInsidePlayer: false });
    scheduleControlsHide({ isPointerInsidePlayer: false });
  }, [isAndroidCompact, scheduleControlsHide, setSessionState]);

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isVideoPlayerKind(state.playerKind)) return;
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
    revealControls();
  }, [revealControls, state.playerKind]);

  const seekBy = useCallback((deltaSeconds: number, options?: { reveal?: boolean }) => {
    const video = videoRef.current;
    if (!video || !isVideoPlayerKind(state.playerKind)) return;
    clearPendingResume();
    const nextTime = Math.max(0, Math.min((Number.isFinite(video.duration) ? video.duration : Infinity), video.currentTime + deltaSeconds));
    video.currentTime = nextTime;
    resumeController.markUserSeek(nextTime);
    setSessionState({ playbackTime: nextTime });
    if (options?.reveal ?? true) {
      revealControls();
    }
  }, [clearPendingResume, revealControls, resumeController, setSessionState, state.playerKind]);

  const unlockOrientation = useCallback(() => {
    void mediaRuntime.setPlayerOrientation("auto").catch(() => {});
    const orientationApi = getScreenOrientationControls();
    if (!orientationApi?.unlock) return;
    try {
      orientationApi.unlock();
    } catch {
      // Runtime không hỗ trợ unlock orientation.
    }
  }, []);

  const lockOrientation = useCallback((mode: FullscreenOrientationMode) => {
    void mediaRuntime.setPlayerOrientation(mode).catch(() => {});
    const orientationApi = getScreenOrientationControls();
    if (!orientationApi?.lock) return;
    const lock = orientationApi.lock.bind(orientationApi);

    const candidates = mode === "landscape"
      ? ["landscape", "landscape-primary"]
      : ["portrait", "portrait-primary"];

    void (async () => {
      for (const candidate of candidates) {
        try {
          await lock(candidate);
          return;
        } catch {
          // Try Android/WebView-compatible fallback next.
        }
      }
    })();
  }, []);

  const applyFullscreenOrientationMode = useCallback((nextMode: FullscreenOrientationMode) => {
    setSessionState((current) => {
      const nextAspectMode = getFullscreenAspectMode(nextMode);
      if (current.fullscreenOrientationMode === nextMode && current.playerAspectMode === nextAspectMode) {
        return {};
      }
      return {
        fullscreenOrientationMode: nextMode,
        playerAspectMode: nextAspectMode,
      };
    });
  }, [getFullscreenAspectMode, setSessionState]);

  const exitPlayerFullscreen = useCallback(async (options?: { lockOrientationMode?: FullscreenOrientationMode | null }) => {
    const nextOrientationMode = options?.lockOrientationMode ?? null;
    postFullscreenExitOrientationRef.current = nextOrientationMode;

    if (nextOrientationMode) {
      lockOrientation(nextOrientationMode);
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    setSessionState({
      isFullscreen: false,
      isPlayerLocked: false,
      isAutoRotateEnabled: false,
      fullscreenOrientationMode: nextOrientationMode ?? "landscape",
      sidebarOpen: false,
    });
    if (!document.fullscreenElement && !nextOrientationMode) {
      unlockOrientation();
    }
    syncPlayerViewport();
  }, [lockOrientation, setSessionState, syncPlayerViewport, unlockOrientation]);

  const requestFullscreen = useCallback(async () => {
    const element = playerContainerRef.current;
    if (!element) return;

    if (state.isFullscreen) {
      await exitPlayerFullscreen();
      return;
    }

    if (document.fullscreenElement && document.fullscreenElement !== element) {
      await document.exitFullscreen().catch(() => {});
    }

    const entered = await tryEnterPlayerFullscreen({
      element,
      video: videoRef.current as FullscreenVideoLike | null,
      allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(state.playerKind),
    });

    if (!entered && !isAndroidCompact) return;
    const nextOrientationMode = resolveOrientationModeFromScreen();

    setSessionState({
      isPlayerLocked: false,
      isAutoRotateEnabled: false,
      fullscreenOrientationMode: nextOrientationMode,
      sidebarOpen: false,
      playerAspectMode: getFullscreenAspectMode(nextOrientationMode),
      isFullscreen: true,
    });
    lockOrientation(nextOrientationMode);
    syncPlayerViewport();
  }, [exitPlayerFullscreen, getFullscreenAspectMode, isAndroidCompact, lockOrientation, platformProfile.allowVideoFullscreenFallback, setSessionState, state.isFullscreen, state.playerKind, syncPlayerViewport]);

  const enterLandscapeFullscreen = useCallback(async () => {
    const targetMode: FullscreenOrientationMode = "landscape";
    preferredFullscreenOrientationRef.current = targetMode;

    if (!state.isFullscreen) {
      const element = playerContainerRef.current;
      if (!element) return;

      if (document.fullscreenElement && document.fullscreenElement !== element) {
        await document.exitFullscreen().catch(() => {});
      }

      const entered = await tryEnterPlayerFullscreen({
        element,
        video: videoRef.current as FullscreenVideoLike | null,
        allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(state.playerKind),
      });

      if (!entered && !isAndroidCompact) return;

      setSessionState({
        isPlayerLocked: false,
        isAutoRotateEnabled: false,
        fullscreenOrientationMode: targetMode,
        sidebarOpen: false,
        playerAspectMode: getFullscreenAspectMode(targetMode),
        isFullscreen: true,
      });
    } else {
      setSessionState({
        fullscreenOrientationMode: targetMode,
        playerAspectMode: getFullscreenAspectMode(targetMode),
        isCompactControlMenuOpen: false,
      });
    }

    applyFullscreenOrientationMode(targetMode);
    lockOrientation(targetMode);
    syncPlayerViewport();
    revealControls();
  }, [applyFullscreenOrientationMode, exitPlayerFullscreen, getFullscreenAspectMode, isAndroidCompact, lockOrientation, platformProfile.allowVideoFullscreenFallback, revealControls, setSessionState, state.fullscreenOrientationMode, state.isFullscreen, state.playerKind, syncPlayerViewport]);

  const onToggleFullscreen = useCallback(() => {
    void requestFullscreen();
    revealControls();
  }, [requestFullscreen, revealControls]);

  const createWatchProgressPayload = useCallback((currentTime: number, duration: number, resumeTime: number): ContinueWatchingItem | null => {
    if (!routeState.movieSlug || routeState.movieSlug === "unknown" || !routeState.episodeName) return null;

    return {
      movieSlug: routeState.movieSlug,
      movieName: decodeUnicode(routeState.movieName || routeState.movieSlug),
      posterUrl: routeState.posterUrl,
      thumbUrl: routeState.thumbUrl,
      originName: decodeUnicode(routeState.originName || ""),
      year: routeState.year || undefined,
      currentEpisode: routeState.currentEpisode,
      episodeCurrent: routeState.episodeCurrent,
      episodeName: routeState.episodeName,
      episodeSlug: routeState.episodeSlug,
      embedUrl: state.resolvedEmbedUrl || "",
      m3u8Url: state.resolvedM3u8Url || "",
      mediaUrl: state.resolvedMediaUrl || "",
      mpegtsUrl: state.resolvedMpegtsUrl || "",
      currentTime,
      resumeTime,
      duration,
      progressSource: "direct",
      subtitleLangUsed: settings.subtitle_lang,
      qualityWatched: currentQualityLabel,
      updatedAt: Date.now(),
    };
  }, [currentQualityLabel, routeState, settings.subtitle_lang, state.resolvedEmbedUrl, state.resolvedM3u8Url, state.resolvedMediaUrl, state.resolvedMpegtsUrl]);

  const progressWriter = useMemo(() => createPlaybackProgressWriter({
    controller: resumeController,
    createPayload: createWatchProgressPayload,
  }), [createWatchProgressPayload, resumeController]);

  const persistPlaybackProgress = useCallback((persistOptions?: { forceKeep?: boolean; forceCloud?: boolean }) => {
    if (!isVideoPlayerKind(state.playerKind)) return;
    progressWriter.persist(videoRef.current, persistOptions);
  }, [progressWriter, state.playerKind]);

  const showGestureHud = useCallback((nextHud: Exclude<MobileGestureHud, null>, autoHide = false) => {
    clearGestureHudTimer();
    setSessionState({ gestureHud: nextHud });
    if (autoHide) {
      gestureHudTimerRef.current = window.setTimeout(() => {
        setSessionState({ gestureHud: null });
        gestureHudTimerRef.current = null;
      }, 800);
    }
  }, [clearGestureHudTimer, setSessionState]);

  const showSeekFlash = useCallback((side: "left" | "right", label: string) => {
    clearSeekFlashTimer();
    setSessionState({ seekFlash: { side, label, key: Date.now() } });
    seekFlashTimerRef.current = window.setTimeout(() => {
      setSessionState({ seekFlash: null });
      seekFlashTimerRef.current = null;
    }, 520);
  }, [clearSeekFlashTimer, setSessionState]);

  const handleSeekControlPress = useCallback((deltaSeconds: number) => {
    const now = Date.now();
    const pending = seekConfirmRef.current;
    if (pending && pending.delta === deltaSeconds && now - pending.at <= 900) {
      seekConfirmRef.current = null;
      seekBy(deltaSeconds, { reveal: false });
      setSessionState({ controlsVisible: false });
      showSeekFlash(deltaSeconds < 0 ? "left" : "right", `${deltaSeconds > 0 ? "+" : ""}${Math.round(deltaSeconds)}s`);
      return;
    }

    seekConfirmRef.current = { delta: deltaSeconds, at: now };
    showGestureHud({
      type: "seek",
      label: "Nhấn lại để tua",
      detail: `${deltaSeconds > 0 ? "+" : ""}${Math.round(deltaSeconds)}s`,
      side: "center",
      placement: "top",
      tone: "seek-compact",
    }, true);
    setSessionState({ controlsVisible: false });
  }, [seekBy, setSessionState, showGestureHud, showSeekFlash]);

  const openSidebarSheet = useCallback(() => {
    if (!hasCompactOptionsSheet && !stateRef.current.isLightsOff) return;
    setSessionState({ isCompactControlMenuOpen: false, sidebarOpen: true });
    revealControls();
  }, [hasCompactOptionsSheet, revealControls, setSessionState]);

  const closeSidebarSheet = useCallback(() => {
    setSessionState({ sidebarOpen: false });
  }, [setSessionState]);

  const shouldIgnoreGestureTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest("button,a,input,select,textarea,[role='button'],[data-player-control]"));
  };

  const handleGesturePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const current = stateRef.current;
    if (!(isAndroidCompact && isVideoPlayerKind(current.playerKind))) return;
    if (event.pointerType === "mouse") return;
    if (shouldIgnoreGestureTarget(event.target)) return;

    const video = videoRef.current;
    const stage = playerContainerRef.current;
    if (!video || !stage) return;

    const rect = stage.getBoundingClientRect();
    const topGestureExclusionPx = Math.max(72, Math.min(rect.height * 0.12, 120));
    if (event.clientY - rect.top <= topGestureExclusionPx) {
      return;
    }
    const side = event.clientX - rect.left < rect.width / 2 ? "left" : "right";
    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    mobileGestureRef.current = {
      active: true,
      pointerId: event.pointerId,
      allowDrag: isAndroidCompact && current.isFullscreen && isVideoPlayerKind(current.playerKind) && !current.isPlayerLocked,
      mode: "none",
      startX: event.clientX,
      startY: event.clientY,
      startTime: currentTime,
      startVolume: settings.volume,
      startBrightness: current.brightnessLevel,
      latestPreviewTime: currentTime,
      latestVolume: settings.volume,
      latestBrightness: current.brightnessLevel,
      moved: false,
      side,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [isAndroidCompact, settings.volume]);

  const handleGesturePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = mobileGestureRef.current;
    if (!gesture?.active || gesture.pointerId !== event.pointerId) return;
    if (!gesture.allowDrag) return;

    const video = videoRef.current;
    if (!video) return;

    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    const threshold = 12;

    if (gesture.mode === "none") {
      if (Math.max(absDx, absDy) < threshold) return;
      gesture.mode = absDx > absDy ? "seek" : gesture.side === "right" ? "volume" : "brightness";
      gesture.moved = true;
      setSessionState({ controlsVisible: false });
    }

    event.preventDefault();

    if (gesture.mode === "seek") {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : stateRef.current.playbackDuration;
      const gestureWidth = Math.max(playerContainerRef.current?.getBoundingClientRect().width ?? window.innerWidth, 1);
      const seekWindow = duration > 0 ? Math.max(45, Math.min(160, duration * 0.12)) : 90;
      const previewTime = clampNumber(gesture.startTime + (dx / gestureWidth) * seekWindow, 0, Math.max(duration, 0));
      gesture.latestPreviewTime = previewTime;
      setSessionState({ playbackTime: previewTime });
      showGestureHud({
        type: "seek",
        label: `Tua tới ${formatDuration(previewTime)}`,
        detail: formatSignedSeconds(previewTime - gesture.startTime),
        side: "center",
        placement: "top",
        tone: "seek-compact",
      });
      return;
    }

    if (gesture.mode === "volume") {
      const nextVolume = clampNumber(gesture.startVolume + (-dy * 0.35), 0, 100);
      gesture.latestVolume = nextVolume;
      video.volume = nextVolume / 100;
      showGestureHud({
        type: "volume",
        label: `Âm lượng ${Math.round(nextVolume)}%`,
        detail: nextVolume === 0 ? "Tắt tiếng" : "Vuốt dọc bên phải",
        side: "right",
      });
      return;
    }

    const nextBrightness = clampNumber(gesture.startBrightness + (-dy * 0.0035), 0.35, 1);
    gesture.latestBrightness = nextBrightness;
    setSessionState({ brightnessLevel: nextBrightness });
    showGestureHud({
      type: "brightness",
      label: `Độ sáng ${Math.round(nextBrightness * 100)}%`,
      detail: "Vuốt dọc bên trái",
      side: "left",
    });
  }, [setSessionState, showGestureHud]);

  const finishMobileGesture = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = mobileGestureRef.current;
    if (!gesture?.active || gesture.pointerId !== event.pointerId) return;

    const video = videoRef.current;
    const stage = playerContainerRef.current;
    mobileGestureRef.current = null;

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released by the browser.
    }

    if (!gesture.moved || gesture.mode === "none") {
      const rect = stage?.getBoundingClientRect();
      const zone = rect ? getTapZone(event.clientX, rect) : "center";
      const now = Date.now();
      const previousTap = lastTapRef.current;
      const isDoubleTap =
        !stateRef.current.isPlayerLocked &&
        zone !== "center" &&
        previousTap &&
        previousTap.zone === zone &&
        now - previousTap.at <= 320 &&
        Math.abs(previousTap.x - event.clientX) <= 48 &&
        Math.abs(previousTap.y - event.clientY) <= 48;

      if (isDoubleTap) {
        const delta = zone === "left" ? -10 : 10;
        seekBy(delta, { reveal: false });
        showSeekFlash(zone, formatSignedSeconds(delta));
        const nextTime = video && Number.isFinite(video.currentTime) ? video.currentTime : stateRef.current.playbackTime;
        showGestureHud({
          type: "seek",
          label: `Đã tua tới ${formatDuration(nextTime)}`,
          detail: formatSignedSeconds(delta),
          side: "center",
          placement: "top",
          tone: "seek-compact",
        }, true);
        lastTapRef.current = null;
        return;
      }

      lastTapRef.current = { at: now, zone, x: event.clientX, y: event.clientY };
      if (stateRef.current.isPlayerLocked) {
        setSessionState({ controlsVisible: false });
        return;
      }
      if (stateRef.current.controlsVisible) {
        hideControls();
      } else {
        revealControls();
      }
      return;
    }

    lastTapRef.current = null;

    if (gesture.mode === "seek" && video) {
      clearPendingResume();
      video.currentTime = gesture.latestPreviewTime;
      resumeController.markUserSeek(gesture.latestPreviewTime);
      setSessionState({ playbackTime: gesture.latestPreviewTime, controlsVisible: false });
      syncVisualState();
      persistPlaybackProgress({ forceKeep: true, forceCloud: true });
    }

    if (gesture.mode === "volume") {
      void updateVolume(Math.round(gesture.latestVolume));
    }

    showGestureHud(
      gesture.mode === "seek"
        ? {
            type: "seek",
            label: `Đã tua tới ${formatDuration(gesture.latestPreviewTime)}`,
            detail: formatSignedSeconds(gesture.latestPreviewTime - gesture.startTime),
            side: "center",
            placement: "top",
            tone: "seek-compact",
          }
        : gesture.mode === "volume"
          ? {
              type: "volume",
              label: `Âm lượng ${Math.round(gesture.latestVolume)}%`,
              detail: "Đã cập nhật",
              side: "right",
            }
          : {
              type: "brightness",
              label: `Độ sáng ${Math.round(gesture.latestBrightness * 100)}%`,
              detail: "Chỉ áp dụng trong app",
              side: "left",
            },
      true
    );
  }, [clearPendingResume, hideControls, persistPlaybackProgress, resumeController, seekBy, setSessionState, showGestureHud, showSeekFlash, syncVisualState, updateVolume]);

  const cancelMobileGesture = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = mobileGestureRef.current;
    if (!gesture?.active || gesture.pointerId !== event.pointerId) return;
    mobileGestureRef.current = null;
    setSessionState({ gestureHud: null });
    syncVisualState();
    revealControls();
  }, [revealControls, setSessionState, syncVisualState]);

  const togglePlayerLock = useCallback(() => {
    if (state.isPlayerLocked) {
      setSessionState({ isPlayerLocked: false });
      revealControls();
      return;
    }

    clearControlsTimer();
    setSessionState({
      isCompactControlMenuOpen: false,
      sidebarOpen: false,
      gestureHud: null,
      isPlayerLocked: true,
      controlsVisible: false,
    });
  }, [clearControlsTimer, revealControls, setSessionState, state.isPlayerLocked]);

  const toggleFullscreenOrientation = useCallback(() => {
    const nextAutoRotateEnabled = !state.isAutoRotateEnabled;
    const nextMode = resolveOrientationModeFromScreen();
    setSessionState({
      isAutoRotateEnabled: nextAutoRotateEnabled,
      isCompactControlMenuOpen: false,
      ...(state.isFullscreen ? {
        fullscreenOrientationMode: nextMode,
        playerAspectMode: getFullscreenAspectMode(nextMode),
      } : {}),
    });
    if (state.isFullscreen) {
      if (nextAutoRotateEnabled) {
        unlockOrientation();
      } else {
        lockOrientation(nextMode);
      }
      syncPlayerViewport();
      revealControls();
    }
  }, [getFullscreenAspectMode, lockOrientation, revealControls, setSessionState, state.isAutoRotateEnabled, state.isFullscreen, syncPlayerViewport, unlockOrientation]);

  const toggleAspectMode = useCallback(() => {
    const nextMode: PlayerAspectMode = state.playerAspectMode === "contain" ? "cover" : state.playerAspectMode === "cover" ? "fill" : "contain";
    setSessionState({ playerAspectMode: nextMode });
    showGestureHud({
      type: "seek",
      label: "Tỷ lệ video",
      detail: nextMode === "cover" ? "Lấp đầy" : nextMode === "fill" ? "Kéo giãn" : "Vừa khung",
      side: "center",
      placement: "top",
      tone: "seek-compact",
    }, true);
    revealControls();
  }, [revealControls, setSessionState, showGestureHud, state.playerAspectMode]);

  const setAspectMode = useCallback((nextMode: PlayerAspectMode) => {
    setSessionState({ playerAspectMode: nextMode, isCompactControlMenuOpen: false });
    showGestureHud({
      type: "seek",
      label: "Tỷ lệ video",
      detail: nextMode === "cover" ? "Lấp đầy" : nextMode === "fill" ? "Kéo giãn" : "Vừa khung",
      side: "center",
      placement: "top",
      tone: "seek-compact",
    }, true);
    revealControls();
  }, [revealControls, setSessionState, showGestureHud]);

  const toggleCompactControlMenu = useCallback(() => {
    setSessionState((current) => ({ isCompactControlMenuOpen: !current.isCompactControlMenuOpen }));
    revealControls();
  }, [revealControls, setSessionState]);

  const setSleepTimer = useCallback((minutes: number) => {
    const normalizedMinutes = minutes === 15 || minutes === 30 || minutes === 45 || minutes === 60 ? minutes : 0;
    if (normalizedMinutes === 0) {
      setSessionState({ sleepTimerMinutes: 0, sleepTimerRemainingSeconds: 0 });
      showGestureHud({
        type: "seek",
        label: "Đã tắt hẹn giờ",
        detail: "Sleep timer tắt",
        side: "center",
        placement: "top",
        tone: "seek-compact",
      }, true);
      return;
    }

    const seconds = normalizedMinutes * 60;
    setSessionState({
      sleepTimerMinutes: normalizedMinutes,
      sleepTimerRemainingSeconds: seconds,
      sidebarOpen: false,
    });
    showGestureHud({
      type: "seek",
      label: `Hẹn giờ ${normalizedMinutes} phút`,
      detail: "Tự tạm dừng phát",
      side: "center",
      placement: "top",
      tone: "seek-compact",
    }, true);
  }, [setSessionState, showGestureHud]);

  const handlePlaybackFailure = useCallback((reason: string) => {
    const recovery = registerPlaybackFailure(recoveryKey, reason);
    if (recovery.shouldRecover) {
      setSessionState({
        playerError: `${reason} Đã tự động xóa cache phát video sau ${recovery.count} lỗi lặp lại. Hãy mở lại tập để lấy nguồn mới từ API.`,
        phase: "failed",
      });
      return;
    }
    setSessionState({ playerError: `Lỗi phát video: ${reason}`, phase: "failed" });
  }, [recoveryKey, setSessionState]);

  useEffect(() => {
    const nextState = createInitialState(routeState, isAndroidCompact, resumeSeed);
    const shouldPreserveFullscreen = document.fullscreenElement === playerContainerRef.current || stateRef.current.isFullscreen;
    const preservedOrientation = stateRef.current.fullscreenOrientationMode;
    nextState.playerAspectMode = platformProfile.defaultAspectMode;
    nextState.sidebarOpen = platformProfile.initialSidebarOpen;
    nextState.isTheaterMode = platformProfile.theaterModeDefault;
    if (shouldPreserveFullscreen) {
      nextState.isFullscreen = true;
      nextState.fullscreenOrientationMode = preservedOrientation;
      nextState.playerAspectMode = getFullscreenAspectMode(preservedOrientation);
      nextState.isAutoRotateEnabled = stateRef.current.isAutoRotateEnabled;
      nextState.sidebarOpen = false;
    }
    store.replaceState(nextState);
    resumeController.reset(resumeSeed);
    switchedServerKeysRef.current.clear();
    startupPlayRequestRef.current = null;
  }, [getFullscreenAspectMode, isAndroidCompact, platformProfile.defaultAspectMode, platformProfile.initialSidebarOpen, platformProfile.theaterModeDefault, resumeController, resumeSeed, routeState, store]);

  useEffect(() => {
    if (!routeState.movieSlug || routeState.movieSlug === "unknown" || !routeState.episodeName) return;
    if (!shouldResolveStoredResume(settings.resume_behavior)) return;
    let cancelled = false;

    async function resolveLatestResume() {
      const localItem = findContinueWatchingItem(routeState.movieSlug, routeState.episodeName, routeState.episodeSlug);
      const cloudItem = await cloudGetLatestWatchHistoryEntry(routeState.movieSlug, routeState.episodeName, routeState.episodeSlug).catch(() => null);
      if (cancelled) return;

      const latestItem = resumeController.resolveNewestProgress(resumeSeed, localItem, cloudItem);
      if (!latestItem) return;

      const nextResume = latestItem.resumeTime ?? latestItem.currentTime;
      const currentPlaybackTime = Number.isFinite(videoRef.current?.currentTime) ? videoRef.current?.currentTime ?? 0 : 0;
      const applied = resumeController.queueResolvedResume({
        candidateResumeTime: nextResume,
        currentPlaybackTime,
        duration: latestItem.duration,
      });

      if (applied) {
        setSessionState({ playbackTime: nextResume });
      }

      const hasRouteSource = Boolean(routeState.embedUrl || routeState.m3u8Url || routeState.mediaUrl || routeState.mpegtsUrl);
      if (!hasRouteSource) {
        setSessionState({
          resolvedEmbedUrl: latestItem.embedUrl || stateRef.current.resolvedEmbedUrl,
          resolvedM3u8Url: latestItem.m3u8Url || stateRef.current.resolvedM3u8Url,
          resolvedMediaUrl: latestItem.mediaUrl || stateRef.current.resolvedMediaUrl,
          resolvedMpegtsUrl: latestItem.mpegtsUrl || stateRef.current.resolvedMpegtsUrl,
        });
      }
    }

    void resolveLatestResume();
    return () => {
      cancelled = true;
    };
  }, [resumeController, resumeSeed, routeState, setSessionState, settings.resume_behavior]);

  useEffect(() => {
    let cancelled = false;

    async function hydrateEpisodeMetadata() {
      if (!routeState.movieSlug || routeState.movieSlug === "unknown") return;

      const current = stateRef.current;
      const hasPreferredDirectSource = Boolean(current.resolvedM3u8Url || current.resolvedMpegtsUrl || current.resolvedMediaUrl);
      const shouldResolveSource = !hasPreferredDirectSource;
      if (shouldResolveSource) {
        setSessionState({ isResolvingSource: true, phase: "resolving-source" });
      }

      try {
        const detail = await getMovieDetail(routeState.movieSlug);
        const normalizedServers = normalizeAvailableServers(detail);
        const { selectedServer, selectedEpisode } = resolveServerSelection(normalizedServers, {
          preferredServerName: routeState.serverName || current.resolvedServerName,
          episodeName: routeState.episodeName,
          episodeSlug: routeState.episodeSlug,
          requirePlayable: shouldResolveSource,
          fallbackToFirstPlayable: shouldResolveSource,
        });

        if (cancelled) return;

        setSessionState({
          availableServers: normalizedServers,
          resolvedServerName: selectedServer?.name || current.resolvedServerName,
        });

        if (!shouldResolveSource || !selectedEpisode) return;

        if (selectedEpisode.link_m3u8) {
          setSessionState({
            resolvedEmbedUrl: selectedEpisode.link_embed || "",
            resolvedM3u8Url: selectedEpisode.link_m3u8,
            resolvedMpegtsUrl: "",
            resolvedMediaUrl: "",
          });
        } else if (selectedEpisode.link_embed) {
          setSessionState({
            resolvedEmbedUrl: selectedEpisode.link_embed,
            resolvedM3u8Url: "",
            resolvedMpegtsUrl: "",
            resolvedMediaUrl: "",
          });
        }
      } catch {
        // Giữ nguyên route state nếu resolve lỗi.
      } finally {
        if (!cancelled && shouldResolveSource) {
          setSessionState({ isResolvingSource: false, phase: "idle" });
        }
      }
    }

    void hydrateEpisodeMetadata();
    return () => {
      cancelled = true;
    };
  }, [routeState, setSessionState]);

  const jumpToEpisode = useCallback((targetEpisode: EpisodeItem, targetServerName: string) => {
    if (!targetEpisode.link_embed && !targetEpisode.link_m3u8) return;

    const shouldKeepFullscreen = stateRef.current.isFullscreen || document.fullscreenElement === playerContainerRef.current;
    if (shouldKeepFullscreen) {
      pendingFullscreenReentryRef.current = true;
      fullscreenReentryAttemptRef.current = 0;
    }

    clearPendingResume();
    const next = new URLSearchParams(searchParams);
    next.set("m3u8Url", targetEpisode.link_m3u8 || "");
    next.set("embedUrl", targetEpisode.link_embed || "");
    next.delete("mpegtsUrl");
    next.delete("mediaUrl");
    next.set("episodeName", targetEpisode.name);
    next.set("episodeSlug", targetEpisode.slug || "");
    next.set("serverName", targetServerName);
    next.set("resumeAt", "0");
    setSearchParams(next, { replace: true });
    setSessionState({
      controlsVisible: !shouldKeepFullscreen,
      sidebarOpen: false,
      isCompactControlMenuOpen: false,
      startupIssue: null,
      playerError: null,
    });
  }, [clearPendingResume, searchParams, setSearchParams, setSessionState]);

  const findAlternativeHlsEpisode = useCallback((): { episode: EpisodeItem; serverName: string } | null => {
    if (!state.availableServers.length) return null;

    for (const server of state.availableServers) {
      if (server.name === state.resolvedServerName) continue;
      const matchedEpisode = server.items.find((episode) => {
        if (!episode.link_m3u8) return false;
        if (routeState.episodeSlug && episode.slug) return episode.slug === routeState.episodeSlug;
        return episode.name === routeState.episodeName;
      });
      if (matchedEpisode) {
        return { episode: matchedEpisode, serverName: server.name };
      }
    }

    return null;
  }, [routeState.episodeName, routeState.episodeSlug, state.availableServers, state.resolvedServerName]);

  const switchToAlternativeHls = useCallback((reason: string): boolean => {
    const currentKey = `${routeState.movieSlug}::${routeState.episodeSlug || routeState.episodeName}::${state.resolvedServerName || "unknown"}`;
    if (switchedServerKeysRef.current.has(currentKey)) return false;

    const alternative = findAlternativeHlsEpisode();
    if (!alternative) {
      setSessionState({ playerError: reason, phase: "failed" });
      return false;
    }

    switchedServerKeysRef.current.add(currentKey);
    setSessionState({ playerError: `${reason} Đang chuyển sang server M3U8 khác.`, phase: "recovering" });
    jumpToEpisode(alternative.episode, alternative.serverName);
    return true;
  }, [findAlternativeHlsEpisode, jumpToEpisode, routeState.episodeName, routeState.episodeSlug, routeState.movieSlug, setSessionState, state.resolvedServerName]);

  const switchToEmbedFallback = useCallback((reason: string): boolean => {
    if (!state.resolvedEmbedUrl) return false;
    setSessionState({
      playerError: `${reason} Chuyển sang nguồn embed.`,
      resolvedM3u8Url: "",
      resolvedMpegtsUrl: "",
      resolvedMediaUrl: "",
      playerKind: "embed",
      playbackSurface: "web",
      phase: "ready",
    });
    return true;
  }, [setSessionState, state.resolvedEmbedUrl]);

  useEffect(() => {
    if (!pendingFullscreenReentryRef.current) return;

    const activeFullscreenElement = document.fullscreenElement;
    if (activeFullscreenElement === playerContainerRef.current) {
      pendingFullscreenReentryRef.current = false;
      fullscreenReentryAttemptRef.current = 0;
      const nextMode = resolveOrientationModeFromScreen();
      setSessionState({
        isFullscreen: true,
        fullscreenOrientationMode: nextMode,
        playerAspectMode: getFullscreenAspectMode(nextMode),
        sidebarOpen: false,
      });
      lockOrientation(nextMode);
      syncPlayerViewport();
      return;
    }

    if (fullscreenReentryAttemptRef.current > 0) {
      pendingFullscreenReentryRef.current = false;
      fullscreenReentryAttemptRef.current = 0;
      return;
    }

    fullscreenReentryAttemptRef.current = 1;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const element = playerContainerRef.current;
      if (!element) {
        pendingFullscreenReentryRef.current = false;
        fullscreenReentryAttemptRef.current = 0;
        return;
      }
      void tryEnterPlayerFullscreen({
        element,
        video: videoRef.current as FullscreenVideoLike | null,
        allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(stateRef.current.playerKind),
      }).then((entered) => {
        if (cancelled) return;
        pendingFullscreenReentryRef.current = false;
        fullscreenReentryAttemptRef.current = 0;
        if (!entered && !isAndroidCompact) return;
        const nextMode = resolveOrientationModeFromScreen();
        setSessionState({
          isFullscreen: true,
          fullscreenOrientationMode: nextMode,
          playerAspectMode: getFullscreenAspectMode(nextMode),
          sidebarOpen: false,
        });
        lockOrientation(nextMode);
        syncPlayerViewport();
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    getFullscreenAspectMode,
    isAndroidCompact,
    lockOrientation,
    platformProfile.allowVideoFullscreenFallback,
    routeState.episodeName,
    routeState.episodeSlug,
    setSessionState,
    syncPlayerViewport,
  ]);

  useEffect(() => {
    const onFullscreenChange = () => {
      const fullscreenElement = document.fullscreenElement;
      const active = fullscreenElement === playerContainerRef.current;
      const postExitOrientation = postFullscreenExitOrientationRef.current;
      const nextOrientationMode = active
        ? preferredFullscreenOrientationRef.current ?? resolveOrientationModeFromScreen()
        : postExitOrientation ?? stateRef.current.fullscreenOrientationMode;
      setSessionState({
        isFullscreen: active,
        fullscreenOrientationMode: nextOrientationMode,
        playerAspectMode: active ? getFullscreenAspectMode(nextOrientationMode) : stateRef.current.playerAspectMode,
        isAutoRotateEnabled: active ? stateRef.current.isAutoRotateEnabled : false,
        sidebarOpen: active ? false : stateRef.current.sidebarOpen,
      });
      if (!active) {
        preferredFullscreenOrientationRef.current = null;
        if (postExitOrientation) {
          lockOrientation(postExitOrientation);
          postFullscreenExitOrientationRef.current = null;
        } else {
          unlockOrientation();
        }
      }
      revealControls();
      syncPlayerViewport();
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [getFullscreenAspectMode, lockOrientation, revealControls, setSessionState, syncPlayerViewport, unlockOrientation]);

  useEffect(() => {
    if (!state.isFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";
    syncPlayerViewport();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
    };
  }, [state.isFullscreen, syncPlayerViewport]);

  useEffect(() => {
    if (!isAndroidCompact) {
      return;
    }

    let disposed = false;

    const syncImmersiveMode = async (enabled: boolean) => {
      try {
        await mediaRuntime.setPlayerImmersiveMode(enabled);
      } catch {
        if (!disposed) {
          // Web fullscreen vẫn chạy được, chỉ thiếu immersive shell.
        }
      }
    };

    void syncImmersiveMode(state.isFullscreen);

    return () => {
      disposed = true;
      void syncImmersiveMode(false);
    };
  }, [isAndroidCompact, state.isFullscreen]);

  useEffect(() => {
    if (!isAndroidCompact) return;

    const handleViewportChange = () => {
      if (stateRef.current.isFullscreen) {
        const nextMode = resolveOrientationModeFromScreen();
        preferredFullscreenOrientationRef.current = stateRef.current.isAutoRotateEnabled ? nextMode : preferredFullscreenOrientationRef.current;
        applyFullscreenOrientationMode(preferredFullscreenOrientationRef.current ?? nextMode);
      }
      syncPlayerViewport();
    };

    const orientationApi = getScreenOrientationControls();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("orientationchange", handleViewportChange);
    orientationApi?.addEventListener?.("change", handleViewportChange);
    handleViewportChange();

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("orientationchange", handleViewportChange);
      orientationApi?.removeEventListener?.("change", handleViewportChange);
    };
  }, [applyFullscreenOrientationMode, isAndroidCompact, syncPlayerViewport]);

  useEffect(() => {
    if (!isAndroidCompact) return;

    if (state.isFullscreen && !wasFullscreenRef.current) {
      const nextMode = resolveOrientationModeFromScreen();
      setSessionState({
        playerAspectMode: getFullscreenAspectMode(nextMode),
        fullscreenOrientationMode: nextMode,
      });
    }

    wasFullscreenRef.current = state.isFullscreen;
  }, [getFullscreenAspectMode, isAndroidCompact, setSessionState, state.isFullscreen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && stateRef.current.isFullscreen) {
        event.preventDefault();
        void exitPlayerFullscreen();
        return;
      }
      if (event.key === "Escape" && stateRef.current.isLightsOff) {
        event.preventDefault();
        setSessionState({ isLightsOff: false, sidebarOpen: false });
        return;
      }

      const action = getPlayerHotkeyAction(event);
      if (!action) return;
      if (action !== "toggle-fullscreen" && !isVideoPlayerKind(stateRef.current.playerKind)) return;

      event.preventDefault();
      if (action === "toggle-play") {
        togglePlayPause();
        return;
      }
      if (action === "seek-backward") {
        seekBy(-10, { reveal: false });
        return;
      }
      if (action === "seek-forward") {
        seekBy(10, { reveal: false });
        return;
      }

      onToggleFullscreen();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exitPlayerFullscreen, onToggleFullscreen, seekBy, togglePlayPause]);

  useEffect(() => {
    const video = videoRef.current;
    let cancelled = false;
    const attachSessionId = attachSessionRef.current + 1;
    attachSessionRef.current = attachSessionId;
    const isStaleAttachSession = () => cancelled || attachSessionId !== attachSessionRef.current;

    playbackAttachmentRef.current?.detach();
    playbackAttachmentRef.current = null;
    startupPlayRequestRef.current = null;
    setSessionState({
      qualityOptions: [],
      selectedQualityLevel: -1,
      playerError: null,
      startupIssue: null,
      phase: "idle",
      playbackSurface: "none",
    });

    const attachSource = async () => {
      if (!video) return;

      if (state.resolvedM3u8Url) {
        setSessionState({
          playerKind: "hls",
          playbackSurface: "web",
          phase: "attaching",
        });
        const hooks = {
          onPhaseChange: (phase: PlaybackRuntimeState["phase"]) => setSessionState({ phase }),
          onQualityOptionsChange: (qualityOptions: QualityOption[]) => setSessionState({ qualityOptions, selectedQualityLevel: -1 }),
          onMetadataReady: () => {
            if (isStaleAttachSession()) return;
            applyResumePosition(video);
            syncVisualState();
            setSessionState({ phase: "awaiting-resume" });
          },
          onCanStart: () => {
            if (isStaleAttachSession()) return;
            startupPlayRequestRef.current = () => video.play();
            void tryStartPlaybackAfterResume(video, () => video.play());
          },
          onFatalError: (reason: string) => {
            if (isStaleAttachSession()) return;
            handlePlaybackFailure(reason);
          },
          onRecovering: (reason: string) => {
            if (isStaleAttachSession()) return;
            setSessionState({ playerError: reason, phase: "recovering" });
          },
        };

        const hlsAttachment = await attachHlsJsSource({
          video,
          url: state.resolvedM3u8Url,
          resumeAt: resumeController.getPendingResume(),
          recoveryKey,
          startupTimeoutMs: platformProfile.startupTimeoutMs,
          hooks,
          onFallbackAlternative: switchToAlternativeHls,
          onFallbackEmbed: switchToEmbedFallback,
        });

        if (isStaleAttachSession()) {
          hlsAttachment?.detach();
          return;
        }

        if (hlsAttachment) {
          playbackAttachmentRef.current = hlsAttachment;
          return;
        }

        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          playbackAttachmentRef.current = attachNativeHlsSource({
            video,
            url: state.resolvedM3u8Url,
            recoveryKey,
            startupTimeoutMs: platformProfile.startupTimeoutMs,
            hooks,
          });
          return;
        }

        setSessionState({ playerError: "Thiết bị không hỗ trợ phát HLS.", phase: "failed" });
        return;
      }

      if (state.resolvedMediaUrl) {
        setSessionState({
          playerKind: "media",
          playbackSurface: "web",
          phase: "attaching",
        });
        const hooks = {
          onPhaseChange: (phase: PlaybackRuntimeState["phase"]) => setSessionState({ phase }),
          onMetadataReady: () => {
            if (isStaleAttachSession()) return;
            applyResumePosition(video);
            syncVisualState();
            setSessionState({ phase: "awaiting-resume" });
          },
          onCanStart: () => {
            if (isStaleAttachSession()) return;
            startupPlayRequestRef.current = () => video.play();
            void tryStartPlaybackAfterResume(video, () => video.play());
          },
          onFatalError: (reason: string) => {
            if (isStaleAttachSession()) return;
            handlePlaybackFailure(reason);
          },
        };
        playbackAttachmentRef.current = attachDirectMediaSource({
          video,
          url: state.resolvedMediaUrl,
          recoveryKey,
          startupTimeoutMs: platformProfile.startupTimeoutMs,
          hooks,
        });
        return;
      }

      if (state.resolvedMpegtsUrl) {
        setSessionState({
          playerKind: "mpegts",
          playbackSurface: "web",
          phase: "attaching",
        });
        const hooks = {
          onPhaseChange: (phase: PlaybackRuntimeState["phase"]) => setSessionState({ phase }),
          onMetadataReady: () => {
            if (isStaleAttachSession()) return;
            applyResumePosition(video);
            syncVisualState();
            setSessionState({ phase: "awaiting-resume" });
          },
          onCanStart: () => {
            if (isStaleAttachSession()) return;
            startupPlayRequestRef.current = () => video.play();
            void tryStartPlaybackAfterResume(video, () => video.play());
          },
          onFatalError: (reason: string) => {
            if (isStaleAttachSession()) return;
            handlePlaybackFailure(reason);
          },
        };
        playbackAttachmentRef.current = await attachMpegTsSource({
          video,
          url: state.resolvedMpegtsUrl,
          recoveryKey,
          startupTimeoutMs: platformProfile.startupTimeoutMs,
          hooks,
        });
        return;
      }

      if (state.resolvedEmbedUrl) {
        setSessionState({
          playerKind: "embed",
          playbackSurface: "web",
          phase: "ready",
        });
        video.pause();
        video.removeAttribute("src");
        video.load();
        return;
      }

      setSessionState({
        playerKind: "none",
        playbackSurface: "none",
        phase: "idle",
      });
      video.pause();
      video.removeAttribute("src");
      video.load();
    };

    void attachSource();

    return () => {
      cancelled = true;
      if (attachSessionRef.current === attachSessionId) {
        attachSessionRef.current += 1;
      }
      startupPlayRequestRef.current = null;
      playbackAttachmentRef.current?.detach();
      playbackAttachmentRef.current = null;
    };
  }, [applyResumePosition, handlePlaybackFailure, platformProfile.startupTimeoutMs, recoveryKey, resumeController, setSessionState, state.resolvedEmbedUrl, state.resolvedM3u8Url, state.resolvedMediaUrl, state.resolvedMpegtsUrl, switchToAlternativeHls, switchToEmbedFallback, syncVisualState, tryStartPlaybackAfterResume]);

  useEffect(() => {
    if (!isVideoPlayerKind(state.playerKind)) return;
    const video = videoRef.current;
    if (!video) return;

    let attempts = 0;
    const timer = window.setInterval(() => {
      if (!startupPlayRequestRef.current || attempts >= platformProfile.startupRetryAttempts) {
        if (startupPlayRequestRef.current) {
          void tryStartPlaybackAfterResume(video, startupPlayRequestRef.current, true);
        }
        window.clearInterval(timer);
        return;
      }

      if (tryStartPlaybackAfterResume(video, startupPlayRequestRef.current)) {
        window.clearInterval(timer);
        return;
      }

      attempts += 1;
    }, platformProfile.startupRetryIntervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [platformProfile.startupRetryAttempts, platformProfile.startupRetryIntervalMs, state.playerKind, tryStartPlaybackAfterResume]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = settings.volume / 100;
  }, [routeState.episodeName, routeState.episodeSlug, settings.volume, state.playerKind]);

  const onChangeServer = useCallback((targetName: string) => {
    const targetServer = state.availableServers.find((server) => server.name === targetName);
    if (!targetServer) return;
    const playable = pickEpisodeForServer(targetServer, routeState.episodeName, routeState.episodeSlug);
    if (!playable) return;
    jumpToEpisode(playable, targetName);
  }, [jumpToEpisode, routeState.episodeName, routeState.episodeSlug, state.availableServers]);

  useEffect(() => {
    if (!isVideoPlayerKind(state.playerKind)) return;
    const video = videoRef.current;
    if (!video || !currentServer) return;

    const handleVideoEnd = () => {
      if (!settings.autoplay) return;
      const currentIndex = currentServer.items.findIndex((episode) => episode.name === routeState.episodeName || episode.slug === routeState.episodeSlug);
      const nextEpisode = currentIndex >= 0 ? currentServer.items[currentIndex + 1] : null;
      if (!nextEpisode || (!nextEpisode.link_embed && !nextEpisode.link_m3u8)) return;
      setSessionState({ nextEpisode, autoplayCountdown: autoplayCountdownSeconds });
      revealControls();
    };

    video.addEventListener("ended", handleVideoEnd);
    return () => video.removeEventListener("ended", handleVideoEnd);
  }, [autoplayCountdownSeconds, currentServer, revealControls, routeState.episodeName, routeState.episodeSlug, setSessionState, settings.autoplay, state.playerKind]);

  useEffect(() => {
    if (state.autoplayCountdown <= 0 || !state.nextEpisode || !currentServer) return;
    const timer = window.setTimeout(() => {
      const nextCountdown = state.autoplayCountdown - 1;
      setSessionState({ autoplayCountdown: nextCountdown });
      if (nextCountdown === 0) {
        jumpToEpisode(state.nextEpisode!, currentServer.name);
        setSessionState({ autoplayCountdown: 0, nextEpisode: null });
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [currentServer, jumpToEpisode, setSessionState, state.autoplayCountdown, state.nextEpisode]);

  useEffect(() => {
    if (state.sleepTimerMinutes <= 0 || state.sleepTimerRemainingSeconds <= 0) return;

    const timer = window.setTimeout(() => {
      const remaining = state.sleepTimerRemainingSeconds - 1;
      if (remaining <= 0) {
        const video = videoRef.current;
        if (video && !video.paused && !video.ended) {
          video.pause();
        }
        setSessionState({
          sleepTimerMinutes: 0,
          sleepTimerRemainingSeconds: 0,
          controlsVisible: false,
        });
        showGestureHud({
          type: "seek",
          label: "Đã tạm dừng theo hẹn giờ",
          detail: "Sleep timer hoàn tất",
          side: "center",
          placement: "top",
          tone: "seek-compact",
        }, true);
        return;
      }
      setSessionState({ sleepTimerRemainingSeconds: remaining });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [setSessionState, showGestureHud, state.sleepTimerMinutes, state.sleepTimerRemainingSeconds]);

  const handleQualityChange = useCallback((levelIndex: number) => {
    playbackAttachmentRef.current?.setQualityLevel?.(levelIndex);
    setSessionState({ selectedQualityLevel: levelIndex });
    revealControls();
  }, [revealControls, setSessionState]);

  useEffect(() => {
    if (!routeState.movieSlug || routeState.movieSlug === "unknown" || !routeState.episodeName) return;
    markEpisodeAsSeen(routeState.movieSlug, routeState.episodeName);
  }, [routeState.episodeName, routeState.movieSlug]);

  useEffect(() => {
    if (!isVideoPlayerKind(state.playerKind)) return;
    const video = videoRef.current;
    if (!video) return;
    let softRecoverTimer: number | null = null;

    const onTimeUpdate = () => {
      applyResumePosition(video);
      if (!stateRef.current.isSeekingSlider) syncVisualState();
      progressWriter.capture(video, false);
    };
    const onPause = () => {
      syncVisualState();
      progressWriter.capture(video, true);
      setSessionState({ controlsVisible: true, phase: "paused" });
    };
    const onPlay = () => {
      applyResumePosition(video);
      syncVisualState();
      setSessionState({ phase: "playing" });
      scheduleControlsHide();
    };
    const onSeeked = () => {
      syncVisualState();
      progressWriter.capture(video, true);
    };
    const onLoadedMetadata = () => {
      applyResumePosition(video);
      syncVisualState();
    };
    const onDurationChange = () => {
      applyResumePosition(video);
      syncVisualState();
    };
    const onEnded = () => {
      progressWriter.handleEnded(video);
      syncVisualState();
      setSessionState({ controlsVisible: true, phase: "ended" });
    };
    const onPageHide = () => progressWriter.capture(video, true);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        progressWriter.capture(video, true);
      }
    };
    const clearSoftRecoverTimer = () => {
      if (softRecoverTimer !== null) {
        window.clearTimeout(softRecoverTimer);
        softRecoverTimer = null;
      }
    };
    const queueSoftRecover = (reason: string) => {
      if (stateRef.current.phase === "failed") return;
      setSessionState((current) => {
        if (current.phase === "failed") return {};
        return { phase: "recovering", playerError: reason };
      });
      clearSoftRecoverTimer();
      softRecoverTimer = window.setTimeout(() => {
        softRecoverTimer = null;
        if (stateRef.current.phase === "failed" || video.ended) return;
        if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA || video.paused) {
          void video.play().catch(() => {});
        }
      }, 900);
    };
    const onWaiting = () => {
      queueSoftRecover("Đường truyền tạm chậm, đang thử khôi phục phát.");
    };
    const onStalled = () => {
      queueSoftRecover("Tín hiệu video bị gián đoạn, đang thử phát lại.");
    };
    const onPlayingStable = () => {
      clearSoftRecoverTimer();
      const currentError = stateRef.current.playerError || "";
      if (stateRef.current.phase === "recovering" && (currentError.includes("Đường truyền") || currentError.includes("Tín hiệu video"))) {
        setSessionState({ phase: "playing", playerError: null });
      }
    };

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("pause", onPause);
    video.addEventListener("play", onPlay);
    video.addEventListener("playing", onPlayingStable);
    video.addEventListener("canplay", onPlayingStable);
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("stalled", onStalled);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("durationchange", onDurationChange);
    video.addEventListener("ended", onEnded);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      progressWriter.capture(video, true);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("playing", onPlayingStable);
      video.removeEventListener("canplay", onPlayingStable);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("stalled", onStalled);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("durationchange", onDurationChange);
      video.removeEventListener("ended", onEnded);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearSoftRecoverTimer();
    };
  }, [applyResumePosition, progressWriter, scheduleControlsHide, setSessionState, state.playerKind, syncVisualState]);

  useEffect(() => {
    if (state.controlsVisible && (isAndroidCompact || !state.isPointerInsidePlayer)) {
      scheduleControlsHide();
    }
    return clearControlsTimer;
  }, [clearControlsTimer, isAndroidCompact, scheduleControlsHide, state.controlsVisible, state.isPointerInsidePlayer]);

  useEffect(() => {
    if (!state.controlsVisible || state.isPlayerLocked) {
      setSessionState({ isCompactControlMenuOpen: false });
    }
  }, [setSessionState, state.controlsVisible, state.isPlayerLocked]);

  useEffect(() => clearGestureHudTimer, [clearGestureHudTimer]);
  useEffect(() => clearSeekFlashTimer, [clearSeekFlashTimer]);

  useEffect(() => {
    return () => {
      if (viewportSyncFrameRef.current !== null) {
        window.cancelAnimationFrame(viewportSyncFrameRef.current);
      }
    };
  }, []);

  const progressPercent = state.playbackDuration > 0 ? Math.min(100, Math.max(0, (state.playbackTime / state.playbackDuration) * 100)) : 0;
  const progressTrackStyle: { background: string } = {
    background: `linear-gradient(90deg, rgb(var(--cp-accent-rgb) / 0.98) 0%, rgb(var(--cp-accent-2-rgb) / 0.92) ${progressPercent}%, rgba(255, 255, 255, 0.18) ${progressPercent}%, rgba(255, 255, 255, 0.08) 100%)`,
  };

  const onSeekChange = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video || !isVideoPlayerKind(state.playerKind)) return;
    clearPendingResume();
    video.currentTime = value;
    resumeController.markUserSeek(value);
    setSessionState({ playbackTime: value });
    revealControls();
  }, [clearPendingResume, revealControls, resumeController, setSessionState, state.playerKind]);

  const beginSliderSeek = useCallback(() => {
    setSessionState({ isSeekingSlider: true });
  }, [setSessionState]);

  const finishSliderSeek = useCallback(() => {
    setSessionState({ isSeekingSlider: false });
    syncVisualState();
    persistPlaybackProgress({ forceKeep: true, forceCloud: true });
    revealControls();
  }, [persistPlaybackProgress, revealControls, setSessionState, syncVisualState]);

  return {
    state,
    playerContainerRef,
    videoRef,
    currentServer,
    currentQualityLabel,
    currentSourceLabel,
    progressPercent,
    progressTrackStyle,
    playbackDurationLabel: formatDurationSafe(state.playbackDuration),
    autoplayProgressPercent: getAutoplayProgressPercent(state.autoplayCountdown, autoplayCountdownSeconds),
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
      handleSeekControlPress,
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
      toggleCompactControlMenu,
      setSleepTimer,
      handleQualityChange,
      onSeekChange,
      beginSliderSeek,
      finishSliderSeek,
      clearAutoplay: () => setSessionState({ autoplayCountdown: 0, nextEpisode: null }),
      onChangeServer,
      jumpToEpisode,
      setIsTheaterMode: (nextUpdater: boolean | ((current: boolean) => boolean)) => {
        setSessionState((current) => ({
          isTheaterMode: typeof nextUpdater === "function" ? (nextUpdater as (current: boolean) => boolean)(current.isTheaterMode) : nextUpdater,
        }));
      },
      setIsLightsOff: (nextUpdater: boolean | ((current: boolean) => boolean)) => {
        setSessionState((current) => ({
          isLightsOff: typeof nextUpdater === "function" ? (nextUpdater as (current: boolean) => boolean)(current.isLightsOff) : nextUpdater,
        }));
      },
      setSidebarOpen: (nextUpdater: boolean | ((current: boolean) => boolean)) => {
        setSessionState((current) => ({
          sidebarOpen: typeof nextUpdater === "function" ? (nextUpdater as (current: boolean) => boolean)(current.sidebarOpen) : nextUpdater,
        }));
      },
    },
  };
}

function formatDurationSafe(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

function formatSignedSeconds(seconds: number): string {
  const rounded = Math.round(seconds);
  if (rounded === 0) return "0s";
  return `${rounded > 0 ? "+" : ""}${rounded}s`;
}

function formatDuration(seconds: number): string {
  return formatDurationSafe(seconds);
}
