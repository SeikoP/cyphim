import type { PlaybackSourcePreference } from "../../domain/media/playback-sources";
import type { PlaybackRuntimeState } from "./types";
import type { PlaybackRouteState } from "./utils";

export function resolveRoutePlaybackUrls(routeState: PlaybackRouteState) {
  const prefersEmbed = routeState.sourcePreference === "embed" && Boolean(routeState.embedUrl);
  return {
    resolvedEmbedUrl: routeState.embedUrl,
    resolvedM3u8Url: prefersEmbed ? "" : routeState.m3u8Url,
    resolvedMpegtsUrl: prefersEmbed ? "" : routeState.mpegtsUrl,
    resolvedMediaUrl: prefersEmbed ? "" : routeState.mediaUrl,
  };
}

export function resolveCurrentPlaybackSourcePreference(
  routeState: PlaybackRouteState,
  playerKind: PlaybackRuntimeState["playerKind"],
): PlaybackSourcePreference {
  if (playerKind === "embed") return "embed";
  return routeState.sourcePreference || "direct";
}


export function createInitialPlaybackState(
  routeState: PlaybackRouteState,
  isAndroidCompact: boolean,
  initialResumeAt = routeState.resumeAt,
  resumeResolutionStatus: PlaybackRuntimeState["resumeResolutionStatus"] = "idle",
): PlaybackRuntimeState {
  return {
    phase: "idle",
    startupIssue: null,
    playerError: null,
    ...resolveRoutePlaybackUrls(routeState),
    isResolvingSource: false,
    episodeMetadataStatus: routeState.movieSlug && routeState.movieSlug !== "unknown" ? "loading" : "idle",
    resumeResolutionStatus,
    effectiveResumeAt: initialResumeAt > 0 ? initialResumeAt : 0,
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
  };
}
