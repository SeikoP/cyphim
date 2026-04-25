import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSettings } from "../contexts/SettingsContext";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { markEpisodeAsSeen } from "../runtime/content/episode-tracker";
import { buildPlaybackRecoveryKey, clearPlaybackRecoveryRecord, registerPlaybackFailure } from "../runtime/recovery/playback-recovery";
import { decodeUnicode, getMovieDetail } from "../services/api";
import { cloudGetLatestWatchHistoryEntry, cloudUpsertWatchHistory } from "../services/cloud";
import { findContinueWatchingItem, upsertContinueWatching } from "../services/library";
import { formatEpisodeLabel } from "../services/text";
import { getPlayerHotkeyAction } from "./player-hotkeys";
import type { ContinueWatchingItem } from "../services/library";
import type { EpisodeItem } from "../types/movie";

type PlayerKind = "none" | "embed" | "hls" | "media" | "mpegts";

interface QualityOption {
  height: number;
  bitrate: number;
}

type HlsErrorDataLike = {
  type?: unknown;
  details?: string;
  fatal?: boolean;
  response?: { code?: unknown; text?: unknown };
  error?: unknown;
  reason?: unknown;
};

type FullscreenCapableElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type MobileFullscreenVideoElement = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
};

type ScreenOrientationWithControls = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
};

type MobileGestureMode = "none" | "seek" | "volume" | "brightness";
type MobileGestureHud = {
  type: Exclude<MobileGestureMode, "none">;
  label: string;
  detail: string;
  side?: "left" | "right" | "center";
} | null;
type SeekFlash = {
  side: "left" | "right";
  label: string;
  key: number;
} | null;
type FullscreenOrientationMode = "landscape" | "portrait";
type TapZone = "left" | "center" | "right";
type PlayerAspectMode = "contain" | "cover" | "fill";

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

function getHlsErrorText(data: HlsErrorDataLike): string {
  const rawError = (data as { error?: unknown }).error;
  if (typeof rawError === "string" && rawError.trim()) return rawError.trim();
  const reason = (data as { reason?: unknown }).reason;
  if (typeof reason === "string" && reason.trim()) return reason.trim();
  const response = data.response as { code?: unknown; text?: unknown } | undefined;
  if (response && typeof response.code === "number") return `HTTP ${response.code}`;
  if (response && typeof response.text === "string" && response.text.trim()) return response.text.trim();
  return data.details || "Lỗi phát HLS";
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

function formatSignedSeconds(seconds: number): string {
  const rounded = Math.round(seconds);
  if (rounded === 0) return "0s";
  return `${rounded > 0 ? "+" : ""}${rounded}s`;
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function getTapZone(clientX: number, rect: DOMRect): TapZone {
  const relativeX = clientX - rect.left;
  if (relativeX <= rect.width * 0.32) return "left";
  if (relativeX >= rect.width * 0.68) return "right";
  return "center";
}

function getScreenOrientationControls(): ScreenOrientationWithControls | null {
  if (typeof screen === "undefined" || !screen.orientation) return null;
  return screen.orientation as ScreenOrientationWithControls;
}

function pickNewestProgress(
  routeResumeAt: number,
  localItem: ContinueWatchingItem | null,
  cloudItem: ContinueWatchingItem | null
): ContinueWatchingItem | null {
  const candidates = [localItem, cloudItem].filter((item): item is ContinueWatchingItem => Boolean(item));
  if (candidates.length === 0) {
    if (routeResumeAt > 0) {
      return {
        movieSlug: "",
        movieName: "",
        posterUrl: "",
        episodeName: "",
        currentTime: routeResumeAt,
        resumeTime: routeResumeAt,
        duration: 0,
        updatedAt: 0,
      };
    }
    return null;
  }

  return candidates.sort((left, right) => {
    if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt;
    return (right.resumeTime ?? right.currentTime) - (left.resumeTime ?? left.currentTime);
  })[0];
}

export function PlayerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, updateVolume } = useSettings();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  const embedUrl = searchParams.get("embedUrl") || "";
  const m3u8Url = searchParams.get("m3u8Url") || "";
  const mpegtsUrl = searchParams.get("mpegtsUrl") || "";
  const mediaUrl = searchParams.get("mediaUrl") || "";
  const resumeAt = Number(searchParams.get("resumeAt") || "0");
  const movieSlug = searchParams.get("movieSlug") || "unknown";
  const movieName = searchParams.get("movieName") || movieSlug;
  const posterUrl = searchParams.get("posterUrl") || "";
  const episodeName = searchParams.get("episodeName") || "tap-1";
  const episodeSlug = searchParams.get("episodeSlug") || "";
  const serverName = searchParams.get("serverName") || "";

  const [playerError, setPlayerError] = useState<string | null>(null);
  const [resolvedEmbedUrl, setResolvedEmbedUrl] = useState(embedUrl);
  const [resolvedM3u8Url, setResolvedM3u8Url] = useState(m3u8Url);
  const [resolvedMpegtsUrl, setResolvedMpegtsUrl] = useState(mpegtsUrl);
  const [resolvedMediaUrl, setResolvedMediaUrl] = useState(mediaUrl);
  const [isResolvingSource, setIsResolvingSource] = useState(false);
  const [availableServers, setAvailableServers] = useState<Array<{ name: string; items: EpisodeItem[] }>>([]);
  const [resolvedServerName, setResolvedServerName] = useState(serverName);
  const [autoplayCountdown, setAutoplayCountdown] = useState(0);
  const [nextEpisode, setNextEpisode] = useState<EpisodeItem | null>(null);
  const [playerKind, setPlayerKind] = useState<PlayerKind>("none");
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([]);
  const [selectedQualityLevel, setSelectedQualityLevel] = useState(-1);
  const [sidebarOpen, setSidebarOpen] = useState(!isAndroidCompact);
  const [isTheaterMode, setIsTheaterMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenOrientationMode, setFullscreenOrientationMode] = useState<FullscreenOrientationMode>("landscape");
  const [playerAspectMode, setPlayerAspectMode] = useState<PlayerAspectMode>("contain");
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isPlayerLocked, setIsPlayerLocked] = useState(false);
  const [isCompactControlMenuOpen, setIsCompactControlMenuOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const [isSeekingSlider, setIsSeekingSlider] = useState(false);
  const [brightnessLevel, setBrightnessLevel] = useState(1);
  const [gestureHud, setGestureHud] = useState<MobileGestureHud>(null);
  const [seekFlash, setSeekFlash] = useState<SeekFlash>(null);
  const recoveryKey = useMemo(
    () => buildPlaybackRecoveryKey(movieSlug, episodeName, resolvedServerName || serverName),
    [episodeName, movieSlug, resolvedServerName, serverName]
  );

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideControlsTimerRef = useRef<number | null>(null);
  const gestureHudTimerRef = useRef<number | null>(null);
  const seekFlashTimerRef = useRef<number | null>(null);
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
  const hlsRef = useRef<{
    destroy: () => void;
    startLoad: () => void;
    recoverMediaError: () => void;
    currentLevel: number;
    levels: Array<{ height: number; bitrate: number }>;
  } | null>(null);
  const mpegtsRef = useRef<{
    destroy: () => void;
    attachMediaElement: (element: HTMLMediaElement) => void;
    load: () => void;
    play: () => Promise<void> | void;
  } | null>(null);
  const switchedServerKeysRef = useRef<Set<string>>(new Set());
  const lastSavedTimeRef = useRef(0);
  const lastPersistedResumeRef = useRef(0);
  const lastCloudSyncTimeRef = useRef(0);
  const hlsRecoveryAttemptsRef = useRef({ network: 0, media: 0 });
  const pendingResumeAtRef = useRef(0);
  const latestProgressRef = useRef({ currentTime: 0, duration: 0, resumeTime: 0 });
  const viewportSyncFrameRef = useRef<number | null>(null);

  const currentServer = useMemo(() => {
    if (!availableServers.length) return undefined;
    return availableServers.find((server) => server.name === resolvedServerName) || availableServers[0];
  }, [availableServers, resolvedServerName]);

  const currentQualityLabel = useMemo(() => {
    const quality = selectedQualityLevel >= 0 ? qualityOptions[selectedQualityLevel] : undefined;
    if (quality?.height) return `${quality.height}p`;
    return settings.quality || "auto";
  }, [qualityOptions, selectedQualityLevel, settings.quality]);

  const currentSourceLabel = useMemo(() => {
    if (playerKind === "hls") return "M3U8";
    if (playerKind === "mpegts") return "MPEG-TS";
    if (playerKind === "embed") return "Embed";
    if (playerKind === "media") return "Media";
    return "Chưa có";
  }, [playerKind]);
  const hasCompactOptionsSheet =
    isAndroidCompact && (availableServers.length > 0 || (playerKind === "hls" && qualityOptions.length > 1));
  const compactOptionsLabel = availableServers.length > 0 ? "Tập và server" : "Tùy chọn";
  const aspectModeLabel = useMemo(() => {
    if (playerAspectMode === "cover") return "Lấp đầy";
    if (playerAspectMode === "fill") return "Kéo giãn";
    return "Vừa khung";
  }, [playerAspectMode]);

  const clearControlsTimer = useCallback(() => {
    if (hideControlsTimerRef.current !== null) {
      window.clearTimeout(hideControlsTimerRef.current);
      hideControlsTimerRef.current = null;
    }
  }, []);

  const scheduleControlsHide = useCallback(() => {
    clearControlsTimer();
    if (!isVideoPlayerKind(playerKind)) {
      setControlsVisible(true);
      return;
    }
    if (!isPlaying) {
      setControlsVisible(true);
      return;
    }
    if (!isAndroidCompact && !isFullscreen) {
      setControlsVisible(true);
      return;
    }

    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2600);
  }, [clearControlsTimer, isAndroidCompact, isFullscreen, isPlaying, playerKind]);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    scheduleControlsHide();
  }, [scheduleControlsHide]);

  const hideControls = useCallback(() => {
    clearControlsTimer();
    setControlsVisible(false);
  }, [clearControlsTimer]);

  const applyResumePosition = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return;
    const targetTime = pendingResumeAtRef.current;
    if (!(targetTime > 0)) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;

    const safeTarget = Math.min(targetTime, Math.max(0, video.duration - 2));
    if (!(safeTarget > 0)) {
      pendingResumeAtRef.current = 0;
      return;
    }

    try {
      video.currentTime = safeTarget;
      setPlaybackTime(safeTarget);
      pendingResumeAtRef.current = 0;
    } catch {
      // Thu thập lại ở loadedmetadata/canplay kế tiếp.
    }
  }, []);

  const syncVisualState = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    setPlaybackTime(Number.isFinite(video.currentTime) ? video.currentTime : 0);
    setPlaybackDuration(Number.isFinite(video.duration) ? video.duration : 0);
    setIsPlaying(!video.paused && !video.ended);
  }, []);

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

  const togglePlayPause = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isVideoPlayerKind(playerKind)) return;

    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
    revealControls();
  }, [playerKind, revealControls]);

  const seekBy = useCallback((deltaSeconds: number, options?: { reveal?: boolean }) => {
    const video = videoRef.current;
    if (!video || !isVideoPlayerKind(playerKind)) return;
    const nextTime = Math.max(0, Math.min((Number.isFinite(video.duration) ? video.duration : Infinity), video.currentTime + deltaSeconds));
    video.currentTime = nextTime;
    setPlaybackTime(nextTime);
    if (options?.reveal ?? true) {
      revealControls();
    }
  }, [playerKind, revealControls]);

  const unlockOrientation = useCallback(() => {
    const orientationApi = getScreenOrientationControls();
    if (!orientationApi?.unlock) return;
    try {
      orientationApi.unlock();
    } catch {
      // Runtime không hỗ trợ unlock orientation.
    }
  }, []);

  const lockOrientation = useCallback((mode: FullscreenOrientationMode) => {
    const orientationApi = getScreenOrientationControls();
    if (orientationApi?.lock) {
      void orientationApi.lock(mode).catch(() => {});
    }
  }, []);

  const exitPlayerFullscreen = useCallback(async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    setIsFullscreen(false);
    setIsPlayerLocked(false);
    setFullscreenOrientationMode("landscape");
    setSidebarOpen(false);
    unlockOrientation();
    syncPlayerViewport();
  }, [syncPlayerViewport, unlockOrientation]);

  const requestFullscreen = useCallback(async () => {
    const element = playerContainerRef.current;
    if (!element) return;

    if (isFullscreen) {
      await exitPlayerFullscreen();
      return;
    }

    try {
      if (!document.fullscreenElement) {
        const fullscreenElement = element as FullscreenCapableElement;
        if (fullscreenElement.requestFullscreen) {
          await fullscreenElement.requestFullscreen();
        } else if (fullscreenElement.webkitRequestFullscreen) {
          await fullscreenElement.webkitRequestFullscreen();
        } else {
          throw new Error("Fullscreen API is unavailable");
        }
        setIsFullscreen(true);
        setIsPlayerLocked(false);
        setFullscreenOrientationMode("landscape");
        setSidebarOpen(false);
        lockOrientation("landscape");
        syncPlayerViewport();
      } else if (document.fullscreenElement === element) {
        await exitPlayerFullscreen();
      } else {
        await document.exitFullscreen().catch(() => {});
        await element.requestFullscreen();
        setIsFullscreen(true);
        setIsPlayerLocked(false);
        setFullscreenOrientationMode("landscape");
        setSidebarOpen(false);
        lockOrientation("landscape");
        syncPlayerViewport();
      }
    } catch {
      const video = videoRef.current as MobileFullscreenVideoElement | null;
      if (video?.webkitEnterFullscreen && isVideoPlayerKind(playerKind)) {
        try {
          video.webkitEnterFullscreen();
          setIsFullscreen(true);
          setIsPlayerLocked(false);
          setFullscreenOrientationMode("landscape");
          setSidebarOpen(false);
          lockOrientation("landscape");
          syncPlayerViewport();
          return;
        } catch {
          // Rơi xuống fallback app fullscreen bên dưới.
        }
      }
      setIsFullscreen(true);
      setIsPlayerLocked(false);
      setFullscreenOrientationMode("landscape");
      setSidebarOpen(false);
      lockOrientation("landscape");
      syncPlayerViewport();
    }
  }, [exitPlayerFullscreen, isFullscreen, lockOrientation, playerKind, syncPlayerViewport]);

  const onToggleFullscreen = useCallback(() => {
    void requestFullscreen();
    revealControls();
  }, [requestFullscreen, revealControls]);

  const createWatchProgressPayload = useCallback((currentTime: number, duration: number, resumeTime: number): ContinueWatchingItem | null => {
    if (!movieSlug || movieSlug === "unknown" || !episodeName) return null;

    return {
      movieSlug,
      movieName: decodeUnicode(movieName || movieSlug),
      posterUrl,
      episodeName,
      episodeSlug,
      embedUrl: resolvedEmbedUrl || "",
      m3u8Url: resolvedM3u8Url || "",
      currentTime,
      resumeTime,
      duration,
      progressSource: "direct",
      subtitleLangUsed: settings.subtitle_lang,
      qualityWatched: currentQualityLabel,
      updatedAt: Date.now(),
    };
  }, [
    currentQualityLabel,
    episodeName,
    episodeSlug,
    movieName,
    movieSlug,
    posterUrl,
    resolvedEmbedUrl,
    resolvedM3u8Url,
    settings.subtitle_lang,
  ]);

  const persistPlaybackProgress = useCallback((options?: { forceKeep?: boolean; forceCloud?: boolean }) => {
    const video = videoRef.current;
    if (!isVideoPlayerKind(playerKind)) return;
    if (!video) return;

    const currentTime = Math.max(
      latestProgressRef.current.currentTime,
      Number.isFinite(video.currentTime) ? video.currentTime : 0
    );
    const duration = Math.max(
      latestProgressRef.current.duration,
      Number.isFinite(video.duration) ? video.duration : 0
    );
    const resumeTime = Math.max(latestProgressRef.current.resumeTime, lastPersistedResumeRef.current, currentTime);
    const payload = createWatchProgressPayload(currentTime, duration, resumeTime);
    if (!payload) return;

    latestProgressRef.current = { currentTime, duration, resumeTime };
    lastPersistedResumeRef.current = resumeTime;
    upsertContinueWatching(payload, { forceKeep: options?.forceKeep });

    const shouldPushCloud =
      options?.forceCloud ||
      Math.abs(resumeTime - lastCloudSyncTimeRef.current) >= 1.2;

    if (shouldPushCloud) {
      lastCloudSyncTimeRef.current = resumeTime;
      void cloudUpsertWatchHistory(payload).catch(() => {});
    }
  }, [createWatchProgressPayload, playerKind]);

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

  const showGestureHud = useCallback((nextHud: Exclude<MobileGestureHud, null>, autoHide = false) => {
    clearGestureHudTimer();
    setGestureHud(nextHud);
    if (autoHide) {
      gestureHudTimerRef.current = window.setTimeout(() => {
        setGestureHud(null);
        gestureHudTimerRef.current = null;
      }, 800);
    }
  }, [clearGestureHudTimer]);

  const showSeekFlash = useCallback((side: "left" | "right", label: string) => {
    clearSeekFlashTimer();
    setSeekFlash({ side, label, key: Date.now() });
    seekFlashTimerRef.current = window.setTimeout(() => {
      setSeekFlash(null);
      seekFlashTimerRef.current = null;
    }, 520);
  }, [clearSeekFlashTimer]);

  const handleSeekControlPress = useCallback((deltaSeconds: number) => {
    const now = Date.now();
    const pending = seekConfirmRef.current;
    if (pending && pending.delta === deltaSeconds && now - pending.at <= 900) {
      seekConfirmRef.current = null;
      seekBy(deltaSeconds);
      showSeekFlash(deltaSeconds < 0 ? "left" : "right", formatSignedSeconds(deltaSeconds));
      return;
    }

    seekConfirmRef.current = { delta: deltaSeconds, at: now };
    showGestureHud(
      {
        type: "seek",
        label: "Nhấn lại để tua",
        detail: formatSignedSeconds(deltaSeconds),
        side: deltaSeconds < 0 ? "left" : "right",
      },
      true
    );
    revealControls();
  }, [revealControls, seekBy, showGestureHud, showSeekFlash]);

  const isAndroidTapOverlayEnabled = isAndroidCompact && isVideoPlayerKind(playerKind);
  const isOneHandGestureEnabled = isAndroidCompact && isFullscreen && isVideoPlayerKind(playerKind) && !isPlayerLocked;
  const openSidebarSheet = useCallback(() => {
    if (!hasCompactOptionsSheet) return;
    setIsCompactControlMenuOpen(false);
    setSidebarOpen(true);
    revealControls();
  }, [hasCompactOptionsSheet, revealControls]);
  const closeSidebarSheet = useCallback(() => {
    setSidebarOpen(false);
  }, []);

  const shouldIgnoreGestureTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    return Boolean(target.closest("button,a,input,select,textarea,[role='button'],[data-player-control]"));
  };

  const handleGesturePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isAndroidTapOverlayEnabled) return;
    if (event.pointerType === "mouse") return;
    if (shouldIgnoreGestureTarget(event.target)) return;

    const video = videoRef.current;
    const stage = playerContainerRef.current;
    if (!video || !stage) return;

    const rect = stage.getBoundingClientRect();
    const side = event.clientX - rect.left < rect.width / 2 ? "left" : "right";
    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    mobileGestureRef.current = {
      active: true,
      pointerId: event.pointerId,
      allowDrag: isOneHandGestureEnabled,
      mode: "none",
      startX: event.clientX,
      startY: event.clientY,
      startTime: currentTime,
      startVolume: settings.volume,
      startBrightness: brightnessLevel,
      latestPreviewTime: currentTime,
      latestVolume: settings.volume,
      latestBrightness: brightnessLevel,
      moved: false,
      side,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [brightnessLevel, isAndroidTapOverlayEnabled, isOneHandGestureEnabled, settings.volume]);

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
      setControlsVisible(false);
    }

    event.preventDefault();

    if (gesture.mode === "seek") {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : playbackDuration;
      const gestureWidth = Math.max(playerContainerRef.current?.getBoundingClientRect().width ?? window.innerWidth, 1);
      const seekWindow = duration > 0 ? Math.max(45, Math.min(160, duration * 0.12)) : 90;
      const previewTime = clampNumber(gesture.startTime + (dx / gestureWidth) * seekWindow, 0, Math.max(duration, 0));
      gesture.latestPreviewTime = previewTime;
      setPlaybackTime(previewTime);
      showGestureHud({
        type: "seek",
        label: `Tua tới ${formatDuration(previewTime)}`,
        detail: formatSignedSeconds(previewTime - gesture.startTime),
        side: "center",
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

    if (gesture.mode === "brightness") {
      const nextBrightness = clampNumber(gesture.startBrightness + (-dy * 0.0035), 0.35, 1);
      gesture.latestBrightness = nextBrightness;
      setBrightnessLevel(nextBrightness);
      showGestureHud({
        type: "brightness",
        label: `Độ sáng ${Math.round(nextBrightness * 100)}%`,
        detail: "Vuốt dọc bên trái",
        side: "left",
      });
    }
  }, [playbackDuration, showGestureHud]);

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
        !isPlayerLocked &&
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
        const nextTime = video && Number.isFinite(video.currentTime) ? video.currentTime : playbackTime;
        showGestureHud(
          {
            type: "seek",
            label: `Đã tua tới ${formatDuration(nextTime)}`,
            detail: formatSignedSeconds(delta),
            side: zone,
          },
          true
        );
        lastTapRef.current = null;
        return;
      }

      lastTapRef.current = { at: now, zone, x: event.clientX, y: event.clientY };
      if (isPlayerLocked) {
        setControlsVisible(false);
        return;
      }
      if (controlsVisible) {
        hideControls();
      } else {
        revealControls();
      }
      return;
    }

    lastTapRef.current = null;

    if (gesture.mode === "seek" && video) {
      video.currentTime = gesture.latestPreviewTime;
      setPlaybackTime(gesture.latestPreviewTime);
      latestProgressRef.current = {
        ...latestProgressRef.current,
        currentTime: gesture.latestPreviewTime,
        resumeTime: Math.max(latestProgressRef.current.resumeTime, gesture.latestPreviewTime),
      };
      syncVisualState();
      persistPlaybackProgress({ forceKeep: true, forceCloud: true });
      revealControls();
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
  }, [controlsVisible, hideControls, isPlayerLocked, persistPlaybackProgress, playbackTime, revealControls, seekBy, showGestureHud, showSeekFlash, syncVisualState, updateVolume]);

  const cancelMobileGesture = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = mobileGestureRef.current;
    if (!gesture?.active || gesture.pointerId !== event.pointerId) return;
    mobileGestureRef.current = null;
    setGestureHud(null);
    syncVisualState();
    revealControls();
  }, [revealControls, syncVisualState]);

  const togglePlayerLock = useCallback(() => {
    if (isPlayerLocked) {
      setIsPlayerLocked(false);
      revealControls();
      return;
    }

    clearControlsTimer();
    setIsCompactControlMenuOpen(false);
    setSidebarOpen(false);
    setGestureHud(null);
    setIsPlayerLocked(true);
    setControlsVisible(false);
  }, [clearControlsTimer, isPlayerLocked, revealControls]);

  const toggleFullscreenOrientation = useCallback(() => {
    const nextMode: FullscreenOrientationMode = fullscreenOrientationMode === "landscape" ? "portrait" : "landscape";
    setFullscreenOrientationMode(nextMode);
    if (isFullscreen) {
      lockOrientation(nextMode);
      syncPlayerViewport();
      revealControls();
    }
  }, [fullscreenOrientationMode, isFullscreen, lockOrientation, revealControls, syncPlayerViewport]);

  const toggleAspectMode = useCallback(() => {
    setPlayerAspectMode((current) => {
      const next = current === "contain" ? "cover" : current === "cover" ? "fill" : "contain";
      const nextLabel = next === "cover" ? "Lấp đầy" : next === "fill" ? "Kéo giãn" : "Vừa khung";
      showGestureHud(
        {
          type: "seek",
          label: "Tỷ lệ video",
          detail: nextLabel,
          side: "center",
        },
        true
      );
      return next;
    });
    revealControls();
  }, [revealControls, showGestureHud]);

  const setAspectMode = useCallback((nextMode: PlayerAspectMode) => {
    setPlayerAspectMode(nextMode);
    showGestureHud(
      {
        type: "seek",
        label: "Tỷ lệ video",
        detail: nextMode === "cover" ? "Lấp đầy" : nextMode === "fill" ? "Kéo giãn" : "Vừa khung",
        side: "center",
      },
      true
    );
    revealControls();
  }, [revealControls, showGestureHud]);

  const toggleCompactControlMenu = useCallback(() => {
    setIsCompactControlMenuOpen((current) => !current);
    revealControls();
  }, [revealControls]);

  const handlePlaybackFailure = useCallback((reason: string) => {
    const recovery = registerPlaybackFailure(recoveryKey, reason);
    if (recovery.shouldRecover) {
      setPlayerError(`${reason} Đã tự động xóa cache phát video sau ${recovery.count} lỗi lặp lại. Hãy mở lại tập để lấy nguồn mới từ API.`);
      return;
    }
    setPlayerError(`Lỗi phát video: ${reason}`);
  }, [recoveryKey]);

  useEffect(() => {
    setResolvedEmbedUrl(embedUrl);
    setResolvedM3u8Url(m3u8Url);
    setResolvedMpegtsUrl(mpegtsUrl);
    setResolvedMediaUrl(mediaUrl);
    setResolvedServerName(serverName);
    setPlayerError(null);
    setQualityOptions([]);
    setSelectedQualityLevel(-1);
    setPlaybackTime(resumeAt > 0 ? resumeAt : 0);
    setPlaybackDuration(0);
    hlsRecoveryAttemptsRef.current = { network: 0, media: 0 };
    pendingResumeAtRef.current = resumeAt > 0 ? resumeAt : 0;
    lastPersistedResumeRef.current = resumeAt > 0 ? resumeAt : 0;
    lastCloudSyncTimeRef.current = resumeAt > 0 ? resumeAt : 0;
    latestProgressRef.current = {
      currentTime: resumeAt > 0 ? resumeAt : 0,
      duration: 0,
      resumeTime: resumeAt > 0 ? resumeAt : 0,
    };
    if (isAndroidCompact) {
      setSidebarOpen(false);
      setIsTheaterMode(true);
    }
  }, [embedUrl, isAndroidCompact, m3u8Url, mediaUrl, mpegtsUrl, resumeAt, serverName]);

  useEffect(() => {
    if (!movieSlug || movieSlug === "unknown" || !episodeName) return;
    let cancelled = false;

    async function resolveLatestResume() {
      const localItem = findContinueWatchingItem(movieSlug, episodeName, episodeSlug);
      const cloudItem = await cloudGetLatestWatchHistoryEntry(movieSlug, episodeName, episodeSlug).catch(() => null);
      if (cancelled) return;

      const latestItem = pickNewestProgress(resumeAt, localItem, cloudItem);
      if (!latestItem) return;

      const nextResume = latestItem.resumeTime ?? latestItem.currentTime;
      if (nextResume > 0) {
        pendingResumeAtRef.current = nextResume;
        lastPersistedResumeRef.current = nextResume;
        latestProgressRef.current = {
          currentTime: nextResume,
          duration: latestItem.duration,
          resumeTime: nextResume,
        };
        setPlaybackTime(nextResume);
      }

      if (!embedUrl && latestItem.embedUrl) {
        setResolvedEmbedUrl(latestItem.embedUrl);
      }
      if (!m3u8Url && latestItem.m3u8Url) {
        setResolvedM3u8Url(latestItem.m3u8Url);
      }
    }

    void resolveLatestResume();
    return () => {
      cancelled = true;
    };
  }, [embedUrl, episodeName, episodeSlug, m3u8Url, movieSlug, resumeAt]);

  useEffect(() => {
    let cancelled = false;

    async function resolveLatestEpisodeSource() {
      if (resolvedEmbedUrl || resolvedM3u8Url || resolvedMpegtsUrl || resolvedMediaUrl) return;
      if (!movieSlug || movieSlug === "unknown") return;
      setIsResolvingSource(true);

      try {
        const detail = await getMovieDetail(movieSlug);
        const normalizedServers = detail.episodes
          .map((server, index) => {
            const items = Array.isArray(server.items)
              ? server.items
              : Array.isArray(server.server_data)
                ? server.server_data
                : [];
            return {
              name: decodeUnicode(server.server_name || `Server ${index + 1}`),
              items,
            };
          })
          .filter((server) => server.items.length > 0);

        const preferredServer = normalizedServers.find((server) => server.name === decodeUnicode(serverName || ""));
        const searchOrder = preferredServer
          ? [preferredServer, ...normalizedServers.filter((server) => server !== preferredServer)]
          : normalizedServers;

        let selectedServer: { name: string; items: EpisodeItem[] } | undefined;
        let selectedEpisode: EpisodeItem | undefined;

        for (const server of searchOrder) {
          const bySlug = episodeSlug
            ? server.items.find((ep) => ep.slug === episodeSlug && (ep.link_embed || ep.link_m3u8))
            : undefined;
          const byName = server.items.find((ep) => ep.name === episodeName && (ep.link_embed || ep.link_m3u8));
          const found = bySlug || byName;
          if (found) {
            selectedServer = server;
            selectedEpisode = found;
            break;
          }
        }

        if (!selectedServer || !selectedEpisode) {
          for (const server of searchOrder) {
            const firstPlayable = server.items.find((ep) => ep.link_embed || ep.link_m3u8);
            if (firstPlayable) {
              selectedServer = server;
              selectedEpisode = firstPlayable;
              break;
            }
          }
        }

        if (cancelled) return;
        setAvailableServers(normalizedServers);

        if (selectedEpisode?.link_m3u8) {
          setResolvedEmbedUrl(selectedEpisode.link_embed || "");
          setResolvedM3u8Url(selectedEpisode.link_m3u8);
          setResolvedMediaUrl("");
          setResolvedServerName(selectedServer?.name || "");
        } else if (selectedEpisode?.link_embed) {
          setResolvedEmbedUrl(selectedEpisode.link_embed);
          setResolvedM3u8Url("");
          setResolvedMediaUrl("");
          setResolvedServerName(selectedServer?.name || "");
        }
      } catch {
        // Giữ nguyên route state nếu resolve lỗi.
      } finally {
        if (!cancelled) setIsResolvingSource(false);
      }
    }

    void resolveLatestEpisodeSource();
    return () => {
      cancelled = true;
    };
  }, [episodeName, episodeSlug, movieSlug, resolvedEmbedUrl, resolvedM3u8Url, resolvedMediaUrl, resolvedMpegtsUrl, serverName]);

  const jumpToEpisode = useCallback((targetEpisode: EpisodeItem, targetServerName: string) => {
    if (!targetEpisode.link_embed && !targetEpisode.link_m3u8) return;

    const next = new URLSearchParams(searchParams);
    next.set("m3u8Url", targetEpisode.link_m3u8 || "");
    next.set("embedUrl", targetEpisode.link_embed || "");
    next.delete("mpegtsUrl");
    next.delete("mediaUrl");
    next.set("episodeName", targetEpisode.name);
    next.set("episodeSlug", targetEpisode.slug || "");
    next.set("serverName", targetServerName);
    next.set("resumeAt", "0");
    setSearchParams(next);
    setControlsVisible(true);
  }, [searchParams, setSearchParams]);

  const findAlternativeHlsEpisode = useCallback((): { episode: EpisodeItem; serverName: string } | null => {
    if (!availableServers.length) return null;

    for (const server of availableServers) {
      if (server.name === resolvedServerName) continue;
      const matchedEpisode = server.items.find((ep) => {
        if (!ep.link_m3u8) return false;
        if (episodeSlug && ep.slug) return ep.slug === episodeSlug;
        return ep.name === episodeName;
      });
      if (matchedEpisode) {
        return { episode: matchedEpisode, serverName: server.name };
      }
    }

    return null;
  }, [availableServers, episodeName, episodeSlug, resolvedServerName]);

  const switchToAlternativeHls = useCallback((reason: string): boolean => {
    const currentKey = `${movieSlug}::${episodeSlug || episodeName}::${resolvedServerName || "unknown"}`;
    if (switchedServerKeysRef.current.has(currentKey)) return false;

    const alternative = findAlternativeHlsEpisode();
    if (!alternative) {
      setPlayerError(reason);
      return false;
    }

    switchedServerKeysRef.current.add(currentKey);
    setPlayerError(`${reason} Đang chuyển sang server M3U8 khác.`);
    jumpToEpisode(alternative.episode, alternative.serverName);
    return true;
  }, [episodeName, episodeSlug, findAlternativeHlsEpisode, jumpToEpisode, movieSlug, resolvedServerName]);

  const switchToEmbedFallback = useCallback((reason: string): boolean => {
    if (!resolvedEmbedUrl) return false;
    setPlayerError(`${reason} Chuyển sang nguồn embed.`);
    setResolvedM3u8Url("");
    setResolvedMpegtsUrl("");
    setResolvedMediaUrl("");
    setPlayerKind("embed");
    return true;
  }, [resolvedEmbedUrl]);

  useEffect(() => {
    const onFullscreenChange = () => {
      const fullscreenElement = document.fullscreenElement;
      const active = fullscreenElement === playerContainerRef.current;
      setIsFullscreen(active);
      if (active) {
        setSidebarOpen(false);
      }
      if (!active) {
        unlockOrientation();
      }
      revealControls();
      syncPlayerViewport();
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [revealControls, syncPlayerViewport, unlockOrientation]);

  useEffect(() => {
    if (!isFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";
    syncPlayerViewport();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
    };
  }, [isFullscreen, syncPlayerViewport]);

  useEffect(() => {
    if (!isAndroidCompact) return;

    const handleViewportChange = () => {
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
  }, [isAndroidCompact, syncPlayerViewport]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && isFullscreen) {
        event.preventDefault();
        void exitPlayerFullscreen();
        return;
      }

      const action = getPlayerHotkeyAction(event);
      if (!action) return;
      if (action !== "toggle-fullscreen" && !isVideoPlayerKind(playerKind)) return;

      event.preventDefault();

      if (action === "toggle-play") {
        togglePlayPause();
        return;
      }
      if (action === "seek-backward") {
        seekBy(-10);
        return;
      }
      if (action === "seek-forward") {
        seekBy(10);
        return;
      }

      onToggleFullscreen();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exitPlayerFullscreen, isFullscreen, onToggleFullscreen, playerKind, seekBy, togglePlayPause]);

  useEffect(() => {
    const video = videoRef.current;
    let cancelled = false;

    mpegtsRef.current?.destroy();
    mpegtsRef.current = null;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    setQualityOptions([]);
    setSelectedQualityLevel(-1);
    setPlayerError(null);

    if (resolvedM3u8Url) {
      setPlayerKind("hls");
      if (!video) return;

      const attachHls = async () => {
        const HlsModule = await import("hls.js");
        const HlsCtor = HlsModule.default;
        if (cancelled) return;

        if (HlsCtor.isSupported()) {
          let hlsStarted = false;
          const hls = new HlsCtor({
            startPosition: pendingResumeAtRef.current > 0 ? pendingResumeAtRef.current : -1,
          });
          hlsRef.current = hls;
          hls.loadSource(resolvedM3u8Url);
          hls.attachMedia(video);

          const startupTimer = window.setTimeout(() => {
            if (hlsStarted || cancelled) return;
            if (switchToAlternativeHls("Nguồn HLS không phản hồi.")) return;
            if (switchToEmbedFallback("Nguồn HLS không phản hồi.")) return;
            setPlayerError("Nguồn HLS không phản hồi.");
          }, 12000);

          hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
            if (cancelled) return;
            hlsStarted = true;
            window.clearTimeout(startupTimer);
            clearPlaybackRecoveryRecord(recoveryKey);
            const nextOptions = hls.levels
              .map((level) => ({ height: level.height, bitrate: level.bitrate }))
              .filter((option) => option.height > 0);
            setQualityOptions(nextOptions);
            setSelectedQualityLevel(-1);
            applyResumePosition(video);
            syncVisualState();
            void video.play().catch(() => {});
          });
          hls.on(HlsCtor.Events.ERROR, (_event: string, data: HlsErrorDataLike) => {
            if (cancelled) return;
            const detailText = getHlsErrorText(data);
            const errorType = String(data.type || "");

            if (data.details === "fragParsingError") {
              if (switchToAlternativeHls(`Nguồn M3U8 hiện tại không tương thích: ${detailText}`)) return;
              if (switchToEmbedFallback(`Nguồn M3U8 hiện tại không tương thích: ${detailText}`)) return;
              handlePlaybackFailure(detailText);
              return;
            }

            if (!data.fatal) return;
            window.clearTimeout(startupTimer);

            if (errorType === HlsCtor.ErrorTypes.NETWORK_ERROR) {
              if (hlsRecoveryAttemptsRef.current.network < 2) {
                hlsRecoveryAttemptsRef.current.network += 1;
                setPlayerError(`Nguồn M3U8 bị gián đoạn mạng. Đang thử lại lần ${hlsRecoveryAttemptsRef.current.network}...`);
                hls.startLoad();
                return;
              }
              if (switchToAlternativeHls(`Nguồn M3U8 lỗi mạng: ${detailText}`)) return;
            }

            if (errorType === HlsCtor.ErrorTypes.MEDIA_ERROR) {
              if (hlsRecoveryAttemptsRef.current.media < 1) {
                hlsRecoveryAttemptsRef.current.media += 1;
                setPlayerError("Nguồn M3U8 gặp lỗi giải mã. Đang thử khôi phục player...");
                hls.recoverMediaError();
                return;
              }
              if (switchToAlternativeHls(`Nguồn M3U8 lỗi giải mã: ${detailText}`)) return;
            }

            if (switchToAlternativeHls(`Nguồn M3U8 gặp lỗi: ${detailText}`)) return;
            if (switchToEmbedFallback(`Nguồn M3U8 gặp lỗi: ${detailText}`)) return;
            handlePlaybackFailure(detailText);
          });

          video.addEventListener("loadedmetadata", () => {
            if (cancelled) return;
            hlsStarted = true;
            window.clearTimeout(startupTimer);
            hlsRecoveryAttemptsRef.current = { network: 0, media: 0 };
            clearPlaybackRecoveryRecord(recoveryKey);
            applyResumePosition(video);
            syncVisualState();
          }, { once: true });

          video.addEventListener("canplay", () => {
            if (cancelled) return;
            applyResumePosition(video);
            syncVisualState();
          }, { once: true });
          return;
        }

        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = resolvedM3u8Url;
          clearPlaybackRecoveryRecord(recoveryKey);
          video.addEventListener("loadedmetadata", () => {
            applyResumePosition(video);
            syncVisualState();
          }, { once: true });
          video.addEventListener("canplay", () => {
            applyResumePosition(video);
            syncVisualState();
          }, { once: true });
          void video.play().catch(() => {});
          return;
        }

        setPlayerError("Thiết bị không hỗ trợ phát HLS.");
      };

      void attachHls();
      return () => {
        cancelled = true;
        hlsRef.current?.destroy();
        hlsRef.current = null;
      };
    }

    if (resolvedMediaUrl) {
      setPlayerKind("media");
      if (!video) return;
      video.src = resolvedMediaUrl;
      clearPlaybackRecoveryRecord(recoveryKey);
      video.addEventListener("loadedmetadata", () => {
        applyResumePosition(video);
        syncVisualState();
      }, { once: true });
      video.addEventListener("canplay", () => {
        applyResumePosition(video);
        syncVisualState();
      }, { once: true });
      void video.play().catch(() => {});
      return;
    }

    if (resolvedMpegtsUrl) {
      setPlayerKind("mpegts");
      if (!video) return;

      const attachMpegTs = async () => {
        const mpegtsModule = await import("mpegts.js");
        if (cancelled) return;
        const mpegts = mpegtsModule.default;
        if (!mpegts.getFeatureList().msePlayback) {
          setPlayerError("Thiết bị không hỗ trợ phát MPEG-TS offline.");
          return;
        }

        const player = mpegts.createPlayer({
          type: "mpegts",
          isLive: false,
          url: resolvedMpegtsUrl,
        });
        mpegtsRef.current = player;
        player.attachMediaElement(video);
        player.load();
        clearPlaybackRecoveryRecord(recoveryKey);
        video.addEventListener("loadedmetadata", () => {
          applyResumePosition(video);
          syncVisualState();
        }, { once: true });
        video.addEventListener("canplay", () => {
          applyResumePosition(video);
          syncVisualState();
        }, { once: true });
        const playAttempt = player.play();
        if (playAttempt && typeof (playAttempt as Promise<void>).catch === "function") {
          void (playAttempt as Promise<void>).catch(() => {});
        }
      };

      void attachMpegTs();
      return () => {
        cancelled = true;
        mpegtsRef.current?.destroy();
        mpegtsRef.current = null;
      };
    }

    if (resolvedEmbedUrl) {
      setPlayerKind("embed");
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      return;
    }

    setPlayerKind("none");
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    return () => {
      cancelled = true;
    };
  }, [
    applyResumePosition,
    handlePlaybackFailure,
    recoveryKey,
    resolvedEmbedUrl,
    resolvedM3u8Url,
    resolvedMediaUrl,
    resolvedMpegtsUrl,
    switchToAlternativeHls,
    switchToEmbedFallback,
    syncVisualState,
  ]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = settings.volume / 100;
  }, [settings.volume, playerKind, episodeName, episodeSlug]);

  const onChangeServer = (targetName: string) => {
    const targetServer = availableServers.find((server) => server.name === targetName);
    if (!targetServer) return;
    const playable = targetServer.items.find((ep) => ep.link_embed || ep.link_m3u8);
    if (!playable) return;
    jumpToEpisode(playable, targetName);
  };

  useEffect(() => {
    if (!isVideoPlayerKind(playerKind)) return;
    const video = videoRef.current;
    if (!video || !currentServer) return;

    const handleVideoEnd = () => {
      if (!settings.autoplay) return;
      const currentIndex = currentServer.items.findIndex((ep) => ep.name === episodeName || ep.slug === episodeSlug);
      const nextEp = currentIndex >= 0 ? currentServer.items[currentIndex + 1] : null;
      if (!nextEp || (!nextEp.link_embed && !nextEp.link_m3u8)) return;
      setNextEpisode(nextEp);
      setAutoplayCountdown(15);
      revealControls();
    };

    video.addEventListener("ended", handleVideoEnd);
    return () => video.removeEventListener("ended", handleVideoEnd);
  }, [currentServer, episodeName, episodeSlug, playerKind, revealControls, settings.autoplay]);

  useEffect(() => {
    if (autoplayCountdown <= 0 || !nextEpisode || !currentServer) return;
    const timer = window.setTimeout(() => {
      const nextCountdown = autoplayCountdown - 1;
      setAutoplayCountdown(nextCountdown);
      if (nextCountdown === 0) {
        jumpToEpisode(nextEpisode, currentServer.name);
        setAutoplayCountdown(0);
        setNextEpisode(null);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoplayCountdown, currentServer, jumpToEpisode, nextEpisode]);

  const handleQualityChange = (levelIndex: number) => {
    if (!hlsRef.current) return;
    hlsRef.current.currentLevel = levelIndex;
    setSelectedQualityLevel(levelIndex);
    revealControls();
  };

  const autoplayProgressPercent = Math.max(0, Math.min(100, (autoplayCountdown / 15) * 100));

  useEffect(() => {
    if (!movieSlug || movieSlug === "unknown") return;
    if (!episodeName) return;
    markEpisodeAsSeen(movieSlug, episodeName);
  }, [episodeName, movieSlug]);

  useEffect(() => {
    if (!isVideoPlayerKind(playerKind)) return;
    const video = videoRef.current;
    if (!video) return;

    const saveIfNeeded = (force = false) => {
      const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const nextResumeTime = force
        ? Math.max(lastPersistedResumeRef.current, currentTime)
        : currentTime >= lastPersistedResumeRef.current + 1
          ? currentTime
          : lastPersistedResumeRef.current;
      latestProgressRef.current = { currentTime, duration, resumeTime: nextResumeTime };
      if (!force && Math.abs(currentTime - lastSavedTimeRef.current) < 1) return;
      lastSavedTimeRef.current = currentTime;
      persistPlaybackProgress({ forceKeep: force, forceCloud: force });
    };

    const onTimeUpdate = () => {
      if (!isSeekingSlider) syncVisualState();
      saveIfNeeded(false);
    };
    const onPause = () => {
      syncVisualState();
      saveIfNeeded(true);
      setControlsVisible(true);
    };
    const onPlay = () => {
      syncVisualState();
      scheduleControlsHide();
    };
    const onSeeked = () => {
      syncVisualState();
      saveIfNeeded(true);
    };
    const onLoadedMetadata = () => syncVisualState();
    const onDurationChange = () => syncVisualState();
    const onEnded = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      latestProgressRef.current = { currentTime: duration, duration, resumeTime: duration };
      lastSavedTimeRef.current = duration;
      lastPersistedResumeRef.current = duration;
      persistPlaybackProgress({ forceCloud: true });
      syncVisualState();
      setControlsVisible(true);
    };
    const onPageHide = () => saveIfNeeded(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        saveIfNeeded(true);
      }
    };

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("pause", onPause);
    video.addEventListener("play", onPlay);
    video.addEventListener("seeked", onSeeked);
    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("durationchange", onDurationChange);
    video.addEventListener("ended", onEnded);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      saveIfNeeded(true);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("durationchange", onDurationChange);
      video.removeEventListener("ended", onEnded);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isSeekingSlider, persistPlaybackProgress, playerKind, scheduleControlsHide, syncVisualState]);

  useEffect(() => {
    if (controlsVisible) {
      scheduleControlsHide();
    }
    return clearControlsTimer;
  }, [clearControlsTimer, controlsVisible, scheduleControlsHide]);

  useEffect(() => {
    if (!controlsVisible || isPlayerLocked) {
      setIsCompactControlMenuOpen(false);
    }
  }, [controlsVisible, isPlayerLocked]);

  useEffect(() => {
    return clearGestureHudTimer;
  }, [clearGestureHudTimer]);

  useEffect(() => {
    return clearSeekFlashTimer;
  }, [clearSeekFlashTimer]);

  useEffect(() => {
    return () => {
      if (viewportSyncFrameRef.current !== null) {
        window.cancelAnimationFrame(viewportSyncFrameRef.current);
      }
    };
  }, []);

  const progressPercent = playbackDuration > 0 ? Math.min(100, Math.max(0, (playbackTime / playbackDuration) * 100)) : 0;
  const playbackDurationLabel = playbackDuration > 0 ? formatDuration(playbackDuration) : "--:--";

  const onSeekChange = (value: number) => {
    const video = videoRef.current;
    if (!video || !isVideoPlayerKind(playerKind)) return;
    video.currentTime = value;
    setPlaybackTime(value);
    latestProgressRef.current = {
      ...latestProgressRef.current,
      currentTime: value,
      resumeTime: Math.max(latestProgressRef.current.resumeTime, value),
    };
    revealControls();
  };

  const finishSliderSeek = useCallback(() => {
    setIsSeekingSlider(false);
    syncVisualState();
    persistPlaybackProgress({ forceKeep: true, forceCloud: true });
    revealControls();
  }, [persistPlaybackProgress, revealControls, syncVisualState]);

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

  const renderSeekFlash = () => {
    if (!seekFlash) return null;
    return (
      <div key={seekFlash.key} className={`cp-player-seek-flash cp-player-seek-flash--${seekFlash.side}`} aria-hidden="true">
        <span className="cp-player-seek-flash__icon">{seekFlash.side === "left" ? <IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--lg" /> : <IconSeekForward className="cp-player-svg-icon cp-player-svg-icon--lg" />}</span>
        <span className="cp-player-seek-flash__value">{seekFlash.label}</span>
      </div>
    );
  };

  const renderVideoControls = () => {
    if (!isVideoPlayerKind(playerKind)) return null;

    if (isAndroidCompact) {
      return (
        <div className={`cp-player-mobile-overlay pointer-events-none absolute inset-0 z-10 ${(controlsVisible || isPlayerLocked) ? "is-visible" : "is-hidden"}`}>
          {!isPlayerLocked && (
            <>
              <div className="cp-player-mobile-meta" data-player-control="true">
                <span className="cp-player-mobile-meta__title">{formatEpisodeLabel(episodeName)}</span>
                <span className="cp-player-mobile-meta__hint">Nhấn 2 lần trái/phải để tua 10 giây · {aspectModeLabel}</span>
              </div>

              <div className="cp-player-mobile-center-controls" data-player-control="true">
                <button type="button" onClick={() => handleSeekControlPress(-10)} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button pointer-events-auto" aria-label="Nhấn hai lần để tua lùi 10 giây">
                  <span className="cp-player-mobile-skip__stack" aria-hidden="true">
                    <span className="cp-player-mobile-skip__icon"><IconSeekBack className="cp-player-svg-icon cp-player-svg-icon--md" /></span>
                    <span className="cp-player-mobile-skip__label">10</span>
                  </span>
                </button>
                <button type="button" onClick={() => togglePlayPause()} className="cp-player-icon cp-player-icon-primary cp-player-icon-touch cp-player-mobile-center-button cp-player-mobile-center-button-primary pointer-events-auto" aria-label={isPlaying ? "Tạm dừng" : "Phát"}>
                  <span className="cp-player-mobile-play__icon" aria-hidden="true">
                    {isPlaying ? <IconPause className="cp-player-svg-icon cp-player-svg-icon--xl" /> : <IconPlay className="cp-player-svg-icon cp-player-svg-icon--fill cp-player-svg-icon--xl" />}
                  </span>
                </button>
                <button type="button" onClick={() => handleSeekControlPress(10)} className="cp-player-icon cp-player-icon-touch cp-player-mobile-center-button pointer-events-auto" aria-label="Nhấn hai lần để tua nhanh 10 giây">
                  <span className="cp-player-mobile-skip__stack" aria-hidden="true">
                    <span className="cp-player-mobile-skip__icon"><IconSeekForward className="cp-player-svg-icon cp-player-svg-icon--md" /></span>
                    <span className="cp-player-mobile-skip__label">10</span>
                  </span>
                </button>
              </div>

              <div className={`cp-player-controls-mobile ${isFullscreen ? "cp-player-controls-mobile-fullscreen" : ""}`} data-player-control="true">
                {isCompactControlMenuOpen && (
                  <div className="cp-player-mobile-menu" data-player-control="true">
                    <div className="cp-player-mobile-menu__section">
                      <span className="cp-player-mobile-menu__label">Tỷ lệ phát</span>
                      <div className="cp-player-mobile-menu__chips">
                        <button type="button" onClick={() => setAspectMode("contain")} className={`cp-player-mobile-menu__chip pointer-events-auto ${playerAspectMode === "contain" ? "is-active" : ""}`}>
                          Vừa khung
                        </button>
                        <button type="button" onClick={() => setAspectMode("cover")} className={`cp-player-mobile-menu__chip pointer-events-auto ${playerAspectMode === "cover" ? "is-active" : ""}`}>
                          Lấp đầy
                        </button>
                        <button type="button" onClick={() => setAspectMode("fill")} className={`cp-player-mobile-menu__chip pointer-events-auto ${playerAspectMode === "fill" ? "is-active" : ""}`}>
                          Kéo giãn
                        </button>
                      </div>
                    </div>
                    <div className="cp-player-mobile-menu__actions">
                      {hasCompactOptionsSheet && (
                        <button type="button" onClick={() => openSidebarSheet()} className="cp-player-mobile-menu__button pointer-events-auto">
                          Tập và server
                        </button>
                      )}
                      {isFullscreen && (
                        <button type="button" onClick={() => toggleFullscreenOrientation()} className="cp-player-mobile-menu__button pointer-events-auto">
                          <span className="cp-player-mobile-menu__button-icon" aria-hidden="true"><IconRotate className="cp-player-svg-icon cp-player-svg-icon--sm" /></span>
                          {fullscreenOrientationMode === "landscape" ? "Xoay dọc" : "Xoay ngang"}
                        </button>
                      )}
                      <button type="button" onClick={() => toggleAspectMode()} className="cp-player-mobile-menu__button pointer-events-auto">
                        <span className="cp-player-mobile-menu__button-icon" aria-hidden="true"><IconAspect className="cp-player-svg-icon cp-player-svg-icon--sm" /></span>
                        Tỷ lệ tiếp theo
                      </button>
                    </div>
                  </div>
                )}
                <div className="cp-player-mobile-time">
                  <span>{formatDuration(playbackTime)}</span>
                  <span className="cp-player-mobile-time__separator">/</span>
                  <span className="cp-player-mobile-time__duration">{playbackDurationLabel}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={Math.max(playbackDuration, 0)}
                  step="0.1"
                  value={Math.min(playbackTime, playbackDuration || playbackTime)}
                  onChange={(event) => onSeekChange(Number(event.target.value))}
                  onPointerDown={() => setIsSeekingSlider(true)}
                  onPointerUp={finishSliderSeek}
                  onPointerCancel={finishSliderSeek}
                  className="cp-player-progress cp-player-progress-touch pointer-events-auto"
                  data-player-control="true"
                  aria-label="Thanh tua video"
                />
                <div className="cp-player-mobile-actions">
                  <button type="button" onClick={() => toggleCompactControlMenu()} className="cp-player-mobile-action pointer-events-auto" aria-label="Mở tùy chỉnh trình phát">
                    <span className="cp-player-mobile-action__icon" aria-hidden="true"><IconMore className="cp-player-svg-icon cp-player-svg-icon--md" /></span>
                  </button>
                  <button type="button" onClick={() => togglePlayerLock()} className="cp-player-mobile-action pointer-events-auto" aria-label="Khóa điều khiển">
                    <span className="cp-player-mobile-action__icon" aria-hidden="true"><IconLock className="cp-player-svg-icon cp-player-svg-icon--md" /></span>
                  </button>
                  <button type="button" onClick={() => onToggleFullscreen()} className="cp-player-mobile-action pointer-events-auto" aria-label={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}>
                    <span className="cp-player-mobile-action__icon" aria-hidden="true">
                      {isFullscreen ? <IconFullscreenExit className="cp-player-svg-icon cp-player-svg-icon--md" /> : <IconFullscreen className="cp-player-svg-icon cp-player-svg-icon--md" />}
                    </span>
                  </button>
                </div>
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
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 transition-opacity duration-200 ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
        <div className="bg-[linear-gradient(180deg,transparent,rgba(4,6,10,0.2)_20%,rgba(4,6,10,0.88))] px-3 pb-3 pt-10 sm:px-4" data-player-control="true">
          <input
            type="range"
            min={0}
            max={Math.max(playbackDuration, 0)}
            step="0.1"
            value={Math.min(playbackTime, playbackDuration || playbackTime)}
            onChange={(event) => onSeekChange(Number(event.target.value))}
            onMouseDown={() => setIsSeekingSlider(true)}
            onMouseUp={() => setIsSeekingSlider(false)}
            onTouchStart={() => setIsSeekingSlider(true)}
            onTouchEnd={() => setIsSeekingSlider(false)}
            className="cp-player-progress pointer-events-auto"
            data-player-control="true"
            aria-label="Thanh tua video"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => togglePlayPause()} className="cp-player-icon pointer-events-auto" aria-label={isPlaying ? "Tạm dừng" : "Phát"}>
                {isPlaying ? <IconPause className="cp-player-svg-icon cp-player-svg-icon--md" /> : <IconPlay className="cp-player-svg-icon cp-player-svg-icon--fill cp-player-svg-icon--md" />}
              </button>
              <button type="button" onClick={() => seekBy(-10)} className="cp-player-icon pointer-events-auto" aria-label="Tua lùi 10 giây">
                -10
              </button>
              <button type="button" onClick={() => seekBy(10)} className="cp-player-icon pointer-events-auto" aria-label="Tua nhanh 10 giây">
                +10
              </button>
              <span className="text-sm font-medium text-white">
                {formatDuration(playbackTime)} / {playbackDurationLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isAndroidCompact && (
                <button type="button" onClick={() => setIsTheaterMode((prev) => !prev)} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                  {isTheaterMode ? "Thu nhỏ player" : "Mở rộng player"}
                </button>
              )}
              <button type="button" onClick={() => onToggleFullscreen()} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                {isFullscreen ? "Thoát fullscreen" : "Fullscreen"}
              </button>
            </div>
          </div>
          {!isAndroidCompact && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <span className="cp-kbd-chip">Space</span>
              <span>Phát / Tạm dừng</span>
              <span className="cp-kbd-chip">←</span>
              <span>-10s</span>
              <span className="cp-kbd-chip">→</span>
              <span>+10s</span>
              <span className="cp-kbd-chip">F</span>
              <span>Fullscreen</span>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderPlayerOptionsPanel = (compact = false) => (
    <div className="cp-soft-list">
      {playerKind === "hls" && qualityOptions.length > 1 && (
        <div className="cp-control-slab space-y-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chất lượng</label>
          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => handleQualityChange(-1)}
              className={`cp-btn text-xs ${selectedQualityLevel === -1 ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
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
                    if (isAndroidCompact) {
                      closeSidebarSheet();
                    }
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

  return (
    <section className={`mx-auto w-full space-y-5 px-4 py-6 sm:px-8 ${isTheaterMode || isFullscreen ? "max-w-none" : "max-w-7xl"}`}>
      {!isFullscreen && (
        <>
          <div className="cp-detail-section cp-reveal p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="cp-eyebrow">Player</p>
                <h1 className="cp-title-page mt-2">Đang xem: {formatEpisodeLabel(episodeName)}</h1>
                <p className="cp-subtitle mt-2">Player dark-only, resume gần realtime và tối ưu cho desktop lẫn Android compact.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {resolvedServerName && <span className="cp-chip">Server: {resolvedServerName}</span>}
                <span className="cp-chip">Nguồn phát: {currentSourceLabel}</span>
                <span className="cp-chip">Chất lượng: {currentQualityLabel}</span>
                <span className="cp-chip">Tiến trình: {Math.floor(progressPercent)}%</span>
              </div>
            </div>
          </div>

          <div className="cp-reveal flex flex-wrap items-center gap-2 text-xs" style={{ animationDelay: "45ms" }}>
            <Link to={movieSlug && movieSlug !== "unknown" ? `/phim/${movieSlug}` : "/"} className="cp-btn cp-btn-ghost">
              Quay lại chi tiết phim
            </Link>
            <Link to="/" className="cp-btn cp-btn-ghost">
              Về trang chủ
            </Link>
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
        <div className="cp-control-slab text-sm text-slate-300">
          Đang tải nguồn phát cho tập này...
        </div>
      )}

      {!isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMpegtsUrl && !resolvedMediaUrl && (
        <div className="cp-error">
          Không tìm thấy nguồn phát cho tập này. Bạn có thể quay lại trang chi tiết để đổi server hoặc tập khác.
        </div>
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
                  <p className="mt-1 text-xs text-slate-400">
                    {nextEpisode ? formatEpisodeLabel(nextEpisode.name || "Tập tiếp theo") : "Tập tiếp theo"}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setAutoplayCountdown(0);
                    setNextEpisode(null);
                  }}
                  className="cp-btn cp-btn-ghost text-sm"
                >
                  Hủy
                </button>
              </div>

              <div className="mt-3 h-2 overflow-hidden rounded-full border border-white/15 bg-white/10">
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#f59e0b,#e50914)] transition-all duration-1000"
                  style={{ width: `${autoplayProgressPercent}%` }}
                />
              </div>
            </div>
          )}

          <div
            ref={playerContainerRef}
            className={`cp-player-stage cp-player-shell ${isFullscreen ? "cp-player-shell-fullscreen" : ""} ${isFullscreen ? `cp-player-shell-fullscreen-${fullscreenOrientationMode}` : ""} ${isPlayerLocked ? "cp-player-shell-locked" : ""}`}
            onMouseMove={() => revealControls()}
            onTouchStart={() => {
              if (!isAndroidCompact) {
                revealControls();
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
                    if (isAndroidCompact) {
                      if (controlsVisible) {
                        hideControls();
                      } else {
                        revealControls();
                      }
                    } else if (isFullscreen) {
                      setControlsVisible((prev) => !prev);
                    } else {
                      togglePlayPause();
                    }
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
                  <div
                    className="cp-player-brightness-overlay"
                    style={{ opacity: clampNumber(1 - brightnessLevel, 0, 0.65) }}
                    aria-hidden="true"
                  />
                )}
                {renderSeekFlash()}
                {renderGestureHud()}
                {renderVideoControls()}
              </div>
            ) : resolvedEmbedUrl ? (
              <div className="cp-player-media-frame">
                <div className={`pointer-events-none absolute inset-x-0 top-0 z-10 p-3 transition-opacity ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/45 px-3 py-2 backdrop-blur">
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
              <div className="cp-detail-section p-5 text-sm text-slate-300">
                Khu vực phát sẽ hiển thị tại đây khi có nguồn phát hợp lệ.
              </div>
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
          <div
            className={`cp-mobile-sheet-backdrop ${isFullscreen ? "cp-mobile-sheet-backdrop-player" : ""}`}
            role="presentation"
            onClick={() => closeSidebarSheet()}
          >
            <aside
              className={`cp-mobile-player-sheet ${isFullscreen ? "cp-mobile-player-sheet-fullscreen" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label="Chọn tập và server"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Luồng chọn tập</p>
                  <h2 className="text-base font-semibold text-white">{formatEpisodeLabel(episodeName)}</h2>
                </div>
                <button type="button" onClick={() => closeSidebarSheet()} className="cp-player-icon" aria-label="Đóng chọn tập">
                  ×
                </button>
              </div>
              {renderPlayerOptionsPanel(true)}
            </aside>
          </div>
        )}

        {!isAndroidCompact && sidebarOpen && !isFullscreen && (
          <aside className={`cp-player-sidebar p-4 ${isTheaterMode ? "cp-player-sidebar-compact" : ""}`}>
            {renderPlayerOptionsPanel(false)}
          </aside>
        )}
      </div>
    </section>
  );
}
