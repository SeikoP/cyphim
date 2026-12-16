import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { buildPlaybackRecoveryKey } from "../../runtime/recovery/playback-recovery";
import { resolveSeasonEpisodeKey } from "../../lib/episode-identity";
import { mediaRuntime } from "../../runtime";
import { markEpisodeAsSeen } from "../../runtime/content/episode-tracker";
import { cloudGetLatestWatchHistoryEntry } from "../../services/cloud";
import { decodeUnicode } from "../../services/text";
import { getMovieDetail } from "../../services/phimapi/detail";
import { loadSupplementalServers } from "../../services/playback-providers/supplemental-sources";
import { isSupplementalServer, mergeSupplementalServers } from "../../domain/media/supplemental-servers";
import { findContinueWatchingItem, type ContinueWatchingItem } from "../../services/library";
import {
  normalizeAvailableServers,
  findEpisodeInServer,
  findNextPlayableEpisode,
  pickEpisodeForServer,
  resolveEpisodeSourcePreference,
  resolveServerSelection,
  type PlaybackSourcePreference,
} from "../../domain/media/playback-sources";
import { formatDuration, formatSignedSeconds } from "../../domain/playback/time";
import {
  clampSystemPercent,
  resolveAndroidGestureStartBrightness,
  resolveAndroidGestureStartVolume,
} from "./android-system-gesture-controls";
import { getPlayerHotkeyAction } from "../player-hotkeys";
import { buildEpisodeSwitchSearchParams, buildPlaybackSwitchSessionPatch } from "./episode-switch-state";
import { useFullscreenController } from "./fullscreen-controller";
import { usePlaybackRecoveryController } from "./playback-recovery-controller";
import { createPlaybackProgressWriter } from "./progress-writer";
import { useEmbedWatchTracker } from "./embed-watch-tracker";
import { getAutoplayProgressPercent, resolveAutoplayCountdownSeconds, resolveResumeSeed, shouldResolveStoredResume } from "./preferences";
import { getPlaybackPlatformProfile } from "./platform-policy";
import {
  carryOverSameMovieSessionState,
  createInitialPlaybackState,
  getPlaybackEpisodeIdentity,
  getPlaybackMovieIdentity,
  resolveCurrentPlaybackSourcePreference,
} from "./route-playback-policy";
import { createResumeController } from "./resume-controller";
import { createSessionStore, useSessionStoreValue } from "./session-store";
import { useSourceAttachmentController } from "./source-attachment-controller";
import type { MobileGestureHud, PlaybackRuntimeState, PlaybackSourceAttachment, PlayerAspectMode, TapZone } from "./types";
import { clampNumber, getPlaybackResumeTime, getTapZone, isAndroidCompactRuntime, isVideoPlayerKind, type PlaybackRouteState } from "./utils";
import type { AppRuntimeStatus } from "../../runtime/status/runtime-status";
import type { EpisodeItem } from "../../types/movie";

interface UsePlaybackRuntimeOptions {
  routeState: PlaybackRouteState;
  searchParams: URLSearchParams;
  setSearchParams: (nextParams: URLSearchParams, options?: { replace?: boolean }) => void;
  runtimeStatus: AppRuntimeStatus | null;
  preferNativeDirectPlayback?: boolean;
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

interface JumpToEpisodeOptions {
  resumeAt?: number;
  forceResume?: boolean;
}

type MobileGestureMode = "none" | "seek" | "volume" | "brightness";
const RESUME_RESOLVE_TIMEOUT_MS = 1200;

export function usePlaybackRuntime(options: UsePlaybackRuntimeOptions) {
  const { routeState, searchParams, setSearchParams, runtimeStatus, preferNativeDirectPlayback = false, settings, updateVolume } = options;
  const isAndroidCompact = isAndroidCompactRuntime(runtimeStatus);
  const platformProfile = useMemo(() => getPlaybackPlatformProfile(isAndroidCompact), [isAndroidCompact]);
  const resumeSeed = useMemo(
    () => routeState.forceResume ? Math.max(routeState.resumeAt, 0) : resolveResumeSeed(routeState.resumeAt, settings.resume_behavior),
    [routeState.forceResume, routeState.resumeAt, settings.resume_behavior]
  );
  const shouldResolveStoredResumeForRoute = useMemo(() => (
    !routeState.forceResume &&
    !routeState.completedResume &&
    Boolean(routeState.movieSlug && routeState.movieSlug !== "unknown" && routeState.episodeName) &&
    shouldResolveStoredResume(settings.resume_behavior)
  ), [
    routeState.completedResume,
    routeState.episodeName,
    routeState.forceResume,
    routeState.movieSlug,
    settings.resume_behavior,
  ]);
  const initialResumeResolutionStatus = shouldResolveStoredResumeForRoute && resumeSeed <= 0 ? "pending" : "ready";
  const autoplayCountdownSeconds = useMemo(
    () => resolveAutoplayCountdownSeconds(settings.autoplay_countdown_seconds),
    [settings.autoplay_countdown_seconds]
  );
  const [store] = useState(() => createSessionStore<PlaybackRuntimeState>(
    createInitialPlaybackState(routeState, isAndroidCompact, resumeSeed, initialResumeResolutionStatus)
  ));
  const state = useSessionStoreValue(store);

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const gestureHudTimerRef = useRef<number | null>(null);
  const seekFlashTimerRef = useRef<number | null>(null);
  const viewportSyncFrameRef = useRef<number | null>(null);
  const visualStateSyncRef = useRef({ at: 0, time: 0 });
  const playbackAttachmentRef = useRef<PlaybackSourceAttachment | null>(null);
  const attachSessionRef = useRef(0);
  const startupPlayRequestRef = useRef<(() => Promise<void> | void) | null>(null);
  const switchedServerKeysRef = useRef<Set<string>>(new Set());
  const routeIdentityRef = useRef<{ movie: string; episode: string } | null>(null);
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
  const androidSystemControlsRef = useRef<{
    volumePercent: number | null;
    brightnessPercent: number | null;
    canWriteBrightness: boolean | null;
  }>({
    volumePercent: null,
    brightnessPercent: null,
    canWriteBrightness: null,
  });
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

  const syncVisualState = useCallback((options?: { force?: boolean }) => {
    const video = videoRef.current;
    if (!video) return;
    const nextTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const now = Date.now();
    if (!options?.force && isAndroidCompact) {
      const previous = visualStateSyncRef.current;
      if (now - previous.at < 500 && Math.abs(nextTime - previous.time) < 0.5) {
        return;
      }
    }
    visualStateSyncRef.current = { at: now, time: nextTime };
    setSessionState({
      playbackTime: nextTime,
      playbackDuration: Number.isFinite(video.duration) ? video.duration : 0,
      isPlaying: !video.paused && !video.ended,
    });
  }, [isAndroidCompact, setSessionState]);

  const clearPendingResume = useCallback(() => {
    resumeController.clearPendingResume();
  }, [resumeController]);

  const applyResumePosition = useCallback((video: HTMLVideoElement | null) => {
    resumeController.applyToVideo(video, (playbackTime) => {
      const playAfterResume = startupPlayRequestRef.current;
      if (playAfterResume) {
        startupPlayRequestRef.current = null;
        const playbackRequest = playAfterResume();
        if (playbackRequest && typeof (playbackRequest as Promise<void>).catch === "function") {
          void (playbackRequest as Promise<void>).catch(() => {});
        }
      }
      setSessionState({ playbackTime, phase: playAfterResume ? "ready" : "awaiting-resume", startupIssue: null });
    });
  }, [resumeController, setSessionState]);

  const tryStartPlaybackAfterResume = useCallback((video: HTMLVideoElement | null, playFn?: () => Promise<void> | void, force = false): boolean => {
    if (!video) return false;

    applyResumePosition(video);
    syncVisualState({ force: true });

    if (!force && resumeController.getPendingResume() > 0) {
      return false;
    }

    if (force && resumeController.getPendingResume() > 0) {
      setSessionState({ startupIssue: "resume-timeout" });
      return false;
    }

    const playbackRequest = playFn ? playFn() : video.play();
    if (playbackRequest && typeof (playbackRequest as Promise<void>).catch === "function") {
      void (playbackRequest as Promise<void>).catch(() => {});
    }
    setSessionState({ phase: "ready" });
    startupPlayRequestRef.current = null;
    return true;
  }, [applyResumePosition, resumeController, setSessionState, syncVisualState]);

  const getPendingResume = useCallback(() => resumeController.getPendingResume(), [resumeController]);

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
        syncVisualState({ force: true });
      });
    });
  }, [syncVisualState]);

  const scheduleControlsHide = useCallback((overrides?: Partial<PlaybackRuntimeState>) => {
    clearControlsTimer();
    const current = {
      ...stateRef.current,
      ...(overrides ?? {}),
    };
    // Embed (iframe) nuốt sự kiện chuột nên không thể dựa vào con trỏ để giữ điều khiển: vẫn tự ẩn sau một lúc.
    if (!isAndroidCompact && current.isPointerInsidePlayer && !current.isPlayerLocked && current.playerKind !== "embed") {
      if (!current.controlsVisible) {
        setSessionState({ controlsVisible: true });
      }
      return;
    }
    const shouldAutoHideEmbedControls = current.playerKind === "embed";
    const shouldAutoHideVideoControls = isVideoPlayerKind(current.playerKind) && !current.isSeekingSlider;
    const shouldKeepVisibleForPanel = current.isCompactControlMenuOpen || (isAndroidCompact && current.sidebarOpen);
    const shouldKeepVisibleForPausedVideo = isVideoPlayerKind(current.playerKind) && (!current.isPlaying || current.phase === "paused" || current.phase === "ended");
    if ((!shouldAutoHideEmbedControls && !shouldAutoHideVideoControls) || shouldKeepVisibleForPanel) {
      if (!current.controlsVisible) {
        setSessionState({ controlsVisible: true });
      }
      return;
    }
    if (shouldKeepVisibleForPausedVideo) {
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
    if (stateRef.current.playerKind === "embed") {
      scheduleControlsHide({ controlsVisible: true, isPointerInsidePlayer: true });
    }
  }, [clearControlsTimer, isAndroidCompact, scheduleControlsHide, setSessionState]);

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

  const {
    enterLandscapeFullscreen,
    exitPlayerFullscreen,
    onToggleFullscreen,
    scheduleFullscreenReentry,
    toggleFullscreenOrientation,
  } = useFullscreenController({
    playerContainerRef,
    videoRef,
    state,
    stateRef,
    isAndroidCompact,
    platformProfile,
    setSessionState,
    syncPlayerViewport,
    revealControls,
    routeEpisodeName: routeState.episodeName,
    routeEpisodeSlug: routeState.episodeSlug,
  });

  const createWatchProgressPayload = useCallback((currentTime: number, duration: number, resumeTime: number): ContinueWatchingItem | null => {
    if (!routeState.movieSlug || routeState.movieSlug === "unknown" || !routeState.episodeName) return null;

    return {
      movieSlug: routeState.movieSlug,
      canonicalMovieKey: routeState.canonicalMovieKey || undefined,
      seasonNumber: routeState.seasonNumber,
      movieName: decodeUnicode(routeState.movieName || routeState.movieSlug),
      posterUrl: routeState.posterUrl,
      thumbUrl: routeState.thumbUrl,
      originName: decodeUnicode(routeState.originName || ""),
      year: routeState.year || undefined,
      currentEpisode: routeState.currentEpisode,
      episodeCurrent: routeState.episodeCurrent,
      episodeName: routeState.episodeName,
      episodeSlug: routeState.episodeSlug,
      episodeKey: routeState.episodeKey || resolveSeasonEpisodeKey(routeState.episodeName, routeState.episodeSlug, routeState.seasonNumber),
      embedUrl: state.resolvedEmbedUrl || "",
      m3u8Url: state.resolvedM3u8Url || "",
      mediaUrl: state.resolvedMediaUrl || "",
      mpegtsUrl: state.resolvedMpegtsUrl || "",
      sourcePreference: state.playerKind === "embed" ? "embed" : "direct",
      currentTime,
      resumeTime,
      duration,
      progressSource: state.playerKind === "none" ? "estimated" : state.playerKind,
      subtitleLangUsed: settings.subtitle_lang,
      qualityWatched: currentQualityLabel,
      updatedAt: Date.now(),
    };
  }, [currentQualityLabel, routeState, settings.subtitle_lang, state.playerKind, state.resolvedEmbedUrl, state.resolvedM3u8Url, state.resolvedMediaUrl, state.resolvedMpegtsUrl]);

  const shouldAllowProgressReset = useCallback(() => (
    !routeState.forceResume &&
    Math.max(
      routeState.resumeAt || 0,
      stateRef.current.effectiveResumeAt || 0,
      resumeController.getLastPersistedResume()
    ) <= 0
  ), [resumeController, routeState.forceResume, routeState.resumeAt]);

  const progressWriter = useMemo(() => createPlaybackProgressWriter({
    controller: resumeController,
    createPayload: createWatchProgressPayload,
  }), [createWatchProgressPayload, resumeController]);

  // Embed không có <video>: chỉ ghi nhận tập đang xem (không đụng tới mốc xem lại của player nhúng).
  const trackEmbedEpisodeVisit = useCallback(() => {
    const seed = Math.max(1, routeState.resumeAt || 0, stateRef.current.effectiveResumeAt || 0);
    void progressWriter.persistSnapshot(
      { currentTime: seed, duration: 0, resumeTime: seed },
      { forceKeep: true, forceCloud: true }
    )?.catch(() => {});
  }, [progressWriter, routeState.resumeAt]);

  useEmbedWatchTracker({
    enabled: state.playerKind === "embed" && state.resumeResolutionStatus !== "pending",
    identityKey: `${routeState.movieSlug}::${routeState.episodeKey || routeState.episodeName}`,
    onTrack: trackEmbedEpisodeVisit,
  });

  const persistPlaybackProgress = useCallback((persistOptions?: { forceKeep?: boolean; forceCloud?: boolean }) => {
    if (!isVideoPlayerKind(state.playerKind)) return;
    void progressWriter.persist(videoRef.current, {
      ...persistOptions,
      allowProgressReset: shouldAllowProgressReset(),
    });
  }, [progressWriter, shouldAllowProgressReset, state.playerKind]);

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

  const rememberSystemVolume = useCallback((percent: number) => {
    androidSystemControlsRef.current.volumePercent = clampSystemPercent(percent);
  }, []);

  const rememberSystemBrightness = useCallback((percent: number, canWrite?: boolean) => {
    androidSystemControlsRef.current.brightnessPercent = clampSystemPercent(percent);
    if (typeof canWrite === "boolean") {
      androidSystemControlsRef.current.canWriteBrightness = canWrite;
    }
  }, []);

  const applyAndroidSystemVolume = useCallback((percent: number) => {
    const nextPercent = clampSystemPercent(percent);
    return mediaRuntime.setSystemMediaVolume(nextPercent).then((result) => {
      rememberSystemVolume(result?.percent ?? nextPercent);
      return result;
    });
  }, [rememberSystemVolume]);

  const applyAndroidSystemBrightness = useCallback((percent: number) => {
    const nextPercent = clampSystemPercent(percent);
    return mediaRuntime.setSystemBrightness(nextPercent).then((result) => {
      rememberSystemBrightness(result?.percent ?? nextPercent, result?.canWrite);
      return result;
    });
  }, [rememberSystemBrightness]);

  useEffect(() => {
    if (!(isAndroidCompact && state.isFullscreen && isVideoPlayerKind(state.playerKind))) return;

    let cancelled = false;
    mediaRuntime.getSystemMediaVolume().then((result) => {
      if (!cancelled && typeof result?.percent === "number") {
        rememberSystemVolume(result.percent);
      }
    }).catch(() => {});
    mediaRuntime.getSystemBrightness().then((result) => {
      if (!cancelled && typeof result?.percent === "number") {
        rememberSystemBrightness(result.percent, result.canWrite);
        if (result.canWrite) {
          setSessionState({ brightnessLevel: 1 });
        }
      }
    }).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isAndroidCompact, rememberSystemBrightness, rememberSystemVolume, setSessionState, state.isFullscreen, state.playerKind]);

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
    const systemControls = androidSystemControlsRef.current;
    mobileGestureRef.current = {
      active: true,
      pointerId: event.pointerId,
      allowDrag: isAndroidCompact && current.isFullscreen && isVideoPlayerKind(current.playerKind) && !current.isPlayerLocked,
      mode: "none",
      startX: event.clientX,
      startY: event.clientY,
      startTime: currentTime,
      startVolume: isAndroidCompact
        ? resolveAndroidGestureStartVolume({
          appVolumePercent: settings.volume,
          systemVolumePercent: systemControls.volumePercent,
        })
        : settings.volume,
      startBrightness: isAndroidCompact
        ? resolveAndroidGestureStartBrightness({
          appBrightnessLevel: current.brightnessLevel,
          systemBrightnessPercent: systemControls.brightnessPercent,
        })
        : current.brightnessLevel,
      latestPreviewTime: currentTime,
      latestVolume: isAndroidCompact
        ? resolveAndroidGestureStartVolume({
          appVolumePercent: settings.volume,
          systemVolumePercent: systemControls.volumePercent,
        })
        : settings.volume,
      latestBrightness: isAndroidCompact
        ? resolveAndroidGestureStartBrightness({
          appBrightnessLevel: current.brightnessLevel,
          systemBrightnessPercent: systemControls.brightnessPercent,
        })
        : current.brightnessLevel,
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
      if (isAndroidCompact) {
        void applyAndroidSystemVolume(Math.round(nextVolume)).then((result) => {
          if (typeof result?.percent === "number") {
            gesture.latestVolume = result.percent;
          }
        }).catch(() => {});
      } else {
        video.volume = nextVolume / 100;
      }
      showGestureHud({
        type: "volume",
        label: `Âm lượng ${Math.round(nextVolume)}%`,
        detail: nextVolume === 0 ? "Tắt tiếng" : "Vuốt dọc bên phải",
        side: "right",
      });
      return;
    }

    const nextBrightness = clampNumber(gesture.startBrightness + (-dy * 0.0035), 0.01, 1);
    gesture.latestBrightness = nextBrightness;
    if (isAndroidCompact) {
      void applyAndroidSystemBrightness(Math.round(nextBrightness * 100)).then((result) => {
        if (typeof result?.percent === "number") {
          gesture.latestBrightness = clampSystemPercent(result.percent) / 100;
        }
        setSessionState({ brightnessLevel: 1 });
      }).catch(() => {
        setSessionState({ brightnessLevel: nextBrightness });
        void mediaRuntime.openWriteSettingsPanel().catch(() => {});
      });
    } else {
      setSessionState({ brightnessLevel: nextBrightness });
    }
    showGestureHud({
      type: "brightness",
      label: `Độ sáng ${Math.round(nextBrightness * 100)}%`,
      detail: "Vuốt dọc bên trái",
      side: "left",
    });
  }, [applyAndroidSystemBrightness, applyAndroidSystemVolume, isAndroidCompact, setSessionState, showGestureHud]);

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
      syncVisualState({ force: true });
      persistPlaybackProgress({ forceKeep: true, forceCloud: true });
    }

    if (gesture.mode === "volume") {
      if (isAndroidCompact) {
        void applyAndroidSystemVolume(Math.round(gesture.latestVolume)).catch(() => {});
      } else {
        void updateVolume(Math.round(gesture.latestVolume));
      }
    }

    if (gesture.mode === "brightness" && isAndroidCompact) {
      void applyAndroidSystemBrightness(Math.round(gesture.latestBrightness * 100)).then(() => {
        setSessionState({ brightnessLevel: 1 });
      }).catch(() => {
        void mediaRuntime.openWriteSettingsPanel().catch(() => {});
      });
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
              detail: isAndroidCompact ? "Đã cập nhật hệ thống" : "Đã cập nhật",
              side: "right",
            }
          : {
              type: "brightness",
              label: `Độ sáng ${Math.round(gesture.latestBrightness * 100)}%`,
              detail: isAndroidCompact ? "Đã cập nhật hệ thống" : "Chỉ áp dụng trong app",
              side: "left",
            },
      true
    );
  }, [applyAndroidSystemBrightness, applyAndroidSystemVolume, clearPendingResume, hideControls, isAndroidCompact, persistPlaybackProgress, resumeController, revealControls, seekBy, setSessionState, showGestureHud, showSeekFlash, syncVisualState, updateVolume]);

  const cancelMobileGesture = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = mobileGestureRef.current;
    if (!gesture?.active || gesture.pointerId !== event.pointerId) return;
    mobileGestureRef.current = null;
    setSessionState({ gestureHud: null });
    syncVisualState({ force: true });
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

  useEffect(() => {
    const previousIdentity = routeIdentityRef.current;
    const nextIdentity = {
      movie: getPlaybackMovieIdentity(routeState),
      episode: getPlaybackEpisodeIdentity(routeState),
    };
    routeIdentityRef.current = nextIdentity;
    const isSameMovie = previousIdentity?.movie === nextIdentity.movie;
    const isSameEpisode = previousIdentity?.episode === nextIdentity.episode;
    const initialState = createInitialPlaybackState(routeState, isAndroidCompact, resumeSeed, initialResumeResolutionStatus);
    const nextState = isSameMovie ? carryOverSameMovieSessionState(stateRef.current, initialState) : initialState;
    const shouldPreserveFullscreen = document.fullscreenElement === playerContainerRef.current || stateRef.current.isFullscreen;
    const preservedOrientation = isAndroidCompact ? "landscape" : stateRef.current.fullscreenOrientationMode;
    nextState.playerAspectMode = platformProfile.defaultAspectMode;
    nextState.sidebarOpen = platformProfile.initialSidebarOpen;
    if (!isSameMovie) nextState.isTheaterMode = platformProfile.theaterModeDefault;
    if (shouldPreserveFullscreen) {
      nextState.isFullscreen = true;
      nextState.fullscreenOrientationMode = preservedOrientation;
      nextState.playerAspectMode = preservedOrientation === "portrait"
        ? platformProfile.fullscreenAspectModePortrait
        : platformProfile.fullscreenAspectModeLandscape;
      nextState.isAutoRotateEnabled = stateRef.current.isAutoRotateEnabled;
      nextState.sidebarOpen = false;
    }
    store.replaceState(nextState);
    resumeController.reset(resumeSeed);
    // Chỉ quên các server đã thử khi sang tập khác; đổi server cùng tập mà xoá thì sẽ chuyển qua lại vô hạn.
    if (!isSameEpisode) switchedServerKeysRef.current.clear();
    startupPlayRequestRef.current = null;
  }, [initialResumeResolutionStatus, isAndroidCompact, platformProfile.defaultAspectMode, platformProfile.fullscreenAspectModeLandscape, platformProfile.fullscreenAspectModePortrait, platformProfile.initialSidebarOpen, platformProfile.theaterModeDefault, resumeController, resumeSeed, routeState, store]);

  useEffect(() => {
    if (!shouldResolveStoredResumeForRoute) {
      setSessionState({
        effectiveResumeAt: resumeSeed,
        resumeResolutionStatus: "ready",
      });
      return;
    }
    let cancelled = false;
    let ready = false;
    let timeoutId: number | null = null;

    const applyResolvedItem = (latestItem: ContinueWatchingItem | null, status: PlaybackRuntimeState["resumeResolutionStatus"]) => {
      const nextResume = latestItem ? getPlaybackResumeTime(latestItem) : resumeSeed;
      const currentPlaybackTime = Number.isFinite(videoRef.current?.currentTime) ? videoRef.current?.currentTime ?? 0 : 0;
      const applied = nextResume > 0 && resumeController.queueResolvedResume({
        candidateResumeTime: nextResume,
        currentPlaybackTime,
        duration: latestItem?.duration ?? 0,
      });

      if (applied) {
        setSessionState({ playbackTime: nextResume });
      }

      const hasRouteSource = Boolean(routeState.embedUrl || routeState.m3u8Url || routeState.mediaUrl || routeState.mpegtsUrl);
      setSessionState({
        effectiveResumeAt: Math.max(nextResume, 0),
        resumeResolutionStatus: status,
        ...(!hasRouteSource && latestItem ? {
          resolvedEmbedUrl: latestItem.embedUrl || stateRef.current.resolvedEmbedUrl,
          resolvedM3u8Url: latestItem.m3u8Url || stateRef.current.resolvedM3u8Url,
          resolvedMediaUrl: latestItem.mediaUrl || stateRef.current.resolvedMediaUrl,
          resolvedMpegtsUrl: latestItem.mpegtsUrl || stateRef.current.resolvedMpegtsUrl,
        } : {}),
      });
    };

    async function resolveLatestResume() {
      const localItem = findContinueWatchingItem(
        routeState.movieSlug,
        routeState.episodeName,
        routeState.episodeSlug,
        routeState.canonicalMovieKey || undefined,
        routeState.episodeKey || resolveSeasonEpisodeKey(routeState.episodeName, routeState.episodeSlug, routeState.seasonNumber)
      );
      const localLatestItem = resumeController.resolveNewestProgress(resumeSeed, localItem, null);
      if (localLatestItem) {
        ready = true;
        applyResolvedItem(localLatestItem, "ready");
      } else {
        setSessionState({ resumeResolutionStatus: "pending", effectiveResumeAt: resumeSeed });
      }

      timeoutId = window.setTimeout(() => {
        if (cancelled || ready) return;
        ready = true;
        applyResolvedItem(localLatestItem, "ready");
      }, RESUME_RESOLVE_TIMEOUT_MS);

      const cloudItem = await cloudGetLatestWatchHistoryEntry(routeState.movieSlug, routeState.episodeName, routeState.episodeSlug, {
        episodeKey: routeState.episodeKey || resolveSeasonEpisodeKey(routeState.episodeName, routeState.episodeSlug, routeState.seasonNumber),
      }).catch(() => null);
      if (cancelled) return;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }

      const latestItem = resumeController.resolveNewestProgress(resumeSeed, localItem, cloudItem);
      ready = true;
      applyResolvedItem(latestItem, "ready");
    }

    void resolveLatestResume();
    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [resumeController, resumeSeed, routeState, setSessionState, shouldResolveStoredResumeForRoute]);

  useEffect(() => {
    let cancelled = false;

    async function hydrateEpisodeMetadata() {
      if (!routeState.movieSlug || routeState.movieSlug === "unknown") {
        setSessionState({ episodeMetadataStatus: "idle" });
        return;
      }

      const current = stateRef.current;
      const hasPreferredDirectSource = Boolean(current.resolvedM3u8Url || current.resolvedMpegtsUrl || current.resolvedMediaUrl);
      const shouldResolveSource = !hasPreferredDirectSource;
      setSessionState({ episodeMetadataStatus: "loading" });
      if (shouldResolveSource) {
        setSessionState({ isResolvingSource: true, phase: "resolving-source" });
      }

      try {
        const detail = await getMovieDetail(routeState.movieSlug);
        const normalizedServers = normalizeAvailableServers(detail);
        // Giữ server nguồn phụ đã tải khi chuyển tập trong cùng phim, tránh server đang xem biến mất rồi hiện lại.
        const knownServers = mergeSupplementalServers(normalizedServers, current.availableServers.filter(isSupplementalServer));
        // Tiếp tục xem từ lịch sử không lưu tên server: suy ra server từ link đang phát để không tự đổi lồng tiếng sang Vietsub.
        const playingUrls = [current.resolvedM3u8Url, current.resolvedMediaUrl, current.resolvedMpegtsUrl, current.resolvedEmbedUrl].filter(Boolean);
        const serverFromPlayingUrl = playingUrls.length > 0
          ? knownServers.find((server) => server.items.some((item) => (
            playingUrls.includes(item.link_m3u8 || "") || playingUrls.includes(item.link_embed || "")
          )))?.name
          : undefined;
        const { selectedServer, selectedEpisode } = resolveServerSelection(knownServers, {
          preferredServerName: routeState.serverName || current.resolvedServerName || serverFromPlayingUrl || "",
          episodeName: routeState.episodeName,
          episodeSlug: routeState.episodeSlug,
          requirePlayable: shouldResolveSource,
          fallbackToFirstPlayable: shouldResolveSource,
        });

        if (cancelled) return;

        setSessionState({
          availableServers: knownServers,
          resolvedServerName: selectedServer?.name || current.resolvedServerName,
          episodeMetadataStatus: "ready",
        });

        // Server dự phòng từ nguồn phụ tải nền, không chặn việc phát nguồn PhimAPI.
        void loadSupplementalServers(routeState.movieSlug, detail, normalizedServers).then((extraServers) => {
          if (cancelled || extraServers.length === 0) return;
          const routeServer = extraServers.find((server) => server.name === routeState.serverName);
          setSessionState({
            availableServers: mergeSupplementalServers(normalizedServers, extraServers),
            ...(routeServer ? { resolvedServerName: routeServer.name } : {}),
          });
        });

        if (!shouldResolveSource || !selectedEpisode) return;

        const preferredSource = resolveEpisodeSourcePreference(selectedEpisode, routeState.sourcePreference);

        if (preferredSource === "embed" && selectedEpisode.link_embed) {
          setSessionState({
            resolvedEmbedUrl: selectedEpisode.link_embed,
            resolvedM3u8Url: "",
            resolvedMpegtsUrl: "",
            resolvedMediaUrl: "",
          });
        } else if (selectedEpisode.link_m3u8) {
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
        if (!cancelled) {
          setSessionState({ episodeMetadataStatus: "error" });
        }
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

  const jumpToEpisode = useCallback((
    targetEpisode: EpisodeItem,
    targetServerName: string,
    requestedSourcePreference?: PlaybackSourcePreference,
    options?: JumpToEpisodeOptions
  ) => {
    const targetSourcePreference = resolveEpisodeSourcePreference(
      targetEpisode,
      requestedSourcePreference || resolveCurrentPlaybackSourcePreference(routeState)
    );
    if (!targetSourcePreference) return;

    const shouldKeepFullscreen = stateRef.current.isFullscreen || document.fullscreenElement === playerContainerRef.current;
    if (shouldKeepFullscreen) {
      scheduleFullscreenReentry();
    }

    clearPendingResume();
    const next = buildEpisodeSwitchSearchParams({
      searchParams,
      targetEpisode,
      targetServerName,
      sourcePreference: targetSourcePreference,
      resumeAt: options?.resumeAt,
      forceResume: options?.forceResume,
    });

    setSearchParams(next, { replace: true });
    setSessionState(buildPlaybackSwitchSessionPatch({
      shouldKeepFullscreen,
      fullscreenOrientationMode: stateRef.current.fullscreenOrientationMode,
      fullscreenAspectModeLandscape: platformProfile.fullscreenAspectModeLandscape,
      fullscreenAspectModePortrait: platformProfile.fullscreenAspectModePortrait,
    }));
  }, [clearPendingResume, platformProfile.fullscreenAspectModeLandscape, platformProfile.fullscreenAspectModePortrait, routeState, scheduleFullscreenReentry, searchParams, setSearchParams, setSessionState]);

  const {
    handlePlaybackFailure,
    switchToAlternativeHls,
    switchToEmbedFallback,
  } = usePlaybackRecoveryController({
    recoveryKey,
    routeState,
    state,
    switchedServerKeysRef,
    setSessionState,
    jumpToEpisode,
  });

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
  }, [exitPlayerFullscreen, onToggleFullscreen, seekBy, setSessionState, togglePlayPause]);

  useSourceAttachmentController({
    videoRef,
    playbackAttachmentRef,
    attachSessionRef,
    startupPlayRequestRef,
    resolvedEmbedUrl: state.resumeResolutionStatus === "pending" ? "" : state.resolvedEmbedUrl,
    resolvedM3u8Url: state.resumeResolutionStatus === "pending" ? "" : state.resolvedM3u8Url,
    resolvedMediaUrl: state.resumeResolutionStatus === "pending" ? "" : state.resolvedMediaUrl,
    resolvedMpegtsUrl: state.resumeResolutionStatus === "pending" ? "" : state.resolvedMpegtsUrl,
    preferNativeDirectPlayback,
    recoveryKey,
    startupTimeoutMs: platformProfile.startupTimeoutMs,
    setSessionState,
    getPendingResume,
    applyResumePosition,
    syncVisualState,
    tryStartPlaybackAfterResume,
    handlePlaybackFailure,
    switchToAlternativeHls,
    switchToEmbedFallback,
  });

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

  const onChangeSourcePreference = useCallback((nextPreference: PlaybackSourcePreference) => {
    if (!currentServer) return;
    const currentEpisode = findEpisodeInServer(currentServer, routeState.episodeName, routeState.episodeSlug);
    if (!currentEpisode) return;

    const targetSourcePreference = resolveEpisodeSourcePreference(currentEpisode, nextPreference);
    if (!targetSourcePreference) return;

    const shouldKeepFullscreen = stateRef.current.isFullscreen || document.fullscreenElement === playerContainerRef.current;
    if (shouldKeepFullscreen) {
      scheduleFullscreenReentry();
    }

    clearPendingResume();
    const next = new URLSearchParams(searchParams);
    next.set("embedUrl", currentEpisode.link_embed || "");
    next.set("m3u8Url", currentEpisode.link_m3u8 || "");
    next.delete("mpegtsUrl");
    next.delete("mediaUrl");
    next.set("sourcePreference", targetSourcePreference);
    next.delete("completed");

    const resumeAt = Math.max(0, Math.floor(stateRef.current.playbackTime || 0));
    if (resumeAt > 0) {
      next.set("resumeAt", String(resumeAt));
      next.set("resumeMode", "force");
    } else {
      next.set("resumeAt", "0");
      next.delete("resumeMode");
    }

    setSearchParams(next, { replace: true });
    setSessionState(buildPlaybackSwitchSessionPatch({
      shouldKeepFullscreen,
      fullscreenOrientationMode: stateRef.current.fullscreenOrientationMode,
      fullscreenAspectModeLandscape: platformProfile.fullscreenAspectModeLandscape,
      fullscreenAspectModePortrait: platformProfile.fullscreenAspectModePortrait,
    }));
  }, [clearPendingResume, currentServer, platformProfile.fullscreenAspectModeLandscape, platformProfile.fullscreenAspectModePortrait, routeState.episodeName, routeState.episodeSlug, scheduleFullscreenReentry, searchParams, setSearchParams, setSessionState]);

  useEffect(() => {
    if (!isVideoPlayerKind(state.playerKind)) return;
    const video = videoRef.current;
    if (!video || !currentServer) return;

    const handleVideoEnd = () => {
      if (!settings.autoplay) return;
      const nextEpisode = findNextPlayableEpisode(currentServer, routeState.episodeName, routeState.episodeSlug);
      if (!nextEpisode) return;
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
      void progressWriter.capture(video, false);
    };
    const onPause = () => {
      clearControlsTimer();
      syncVisualState({ force: true });
      void progressWriter.capture(video, true);
      setSessionState({ controlsVisible: true, phase: "paused" });
    };
    const onPlay = () => {
      applyResumePosition(video);
      syncVisualState({ force: true });
      setSessionState({ isPlaying: true, phase: "playing" });
      scheduleControlsHide({ isPlaying: true, phase: "playing" });
    };
    const onSeeked = () => {
      syncVisualState({ force: true });
      void progressWriter.capture(video, true);
    };
    const onLoadedMetadata = () => {
      applyResumePosition(video);
      syncVisualState({ force: true });
    };
    const onDurationChange = () => {
      applyResumePosition(video);
      syncVisualState({ force: true });
    };
    const onEnded = () => {
      void progressWriter.handleEnded(video);
      syncVisualState({ force: true });
      setSessionState({ controlsVisible: true, phase: "ended" });
    };
    const onPageHide = () => {
      void progressWriter.finishSession(video);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        void progressWriter.finishSession(video);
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
      void progressWriter.finishSession(video);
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
  }, [applyResumePosition, clearControlsTimer, progressWriter, scheduleControlsHide, setSessionState, state.playerKind, syncVisualState]);

  useEffect(() => {
    if (state.controlsVisible && (isAndroidCompact || !state.isPointerInsidePlayer || state.playerKind === "embed")) {
      scheduleControlsHide();
    }
    return clearControlsTimer;
  }, [clearControlsTimer, isAndroidCompact, scheduleControlsHide, state.controlsVisible, state.isPointerInsidePlayer, state.playerKind]);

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
    syncVisualState({ force: true });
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
    playbackDurationLabel: formatDuration(state.playbackDuration),
    autoplayProgressPercent: getAutoplayProgressPercent(state.autoplayCountdown, autoplayCountdownSeconds),
    compactOptionsLabel,
    aspectModeLabel,
    hasCompactOptionsSheet,
    isAndroidCompact,
    actions: {
      togglePlayPause,
      seekBy,
      exitPlayerFullscreen,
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
      onChangeSourcePreference,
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
