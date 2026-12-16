import type { PlaybackSourcePreference } from "../../domain/media/playback-sources";
import { normalizeEpisodeKey } from "../../lib/episode-identity";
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

// Chỉ theo lựa chọn của người xem trên route. Embed do tự động dự phòng (nguồn M3U8 lỗi ở một tập)
// không được kéo sang các tập sau, nếu không cả bộ phim sẽ bị kẹt ở nguồn embed.
export function resolveCurrentPlaybackSourcePreference(routeState: PlaybackRouteState): PlaybackSourcePreference {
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

export function getPlaybackMovieIdentity(routeState: PlaybackRouteState): string {
  return routeState.canonicalMovieKey || routeState.movieSlug;
}

// Danh tính tập (không gồm server): đổi server cùng tập vẫn là cùng một tập.
export function getPlaybackEpisodeIdentity(routeState: PlaybackRouteState): string {
  const episodeKey = routeState.episodeKey || normalizeEpisodeKey(routeState.episodeName, routeState.episodeSlug);
  return `${getPlaybackMovieIdentity(routeState)}::${episodeKey}`;
}

// Chuyển tập trong cùng phim giữ lựa chọn của người xem (hẹn giờ ngủ, chế độ rạp, tắt đèn, độ sáng)
// và danh sách server để thanh chọn tập/nút "tập tiếp" không chớp mất trong lúc tải lại metadata.
export function carryOverSameMovieSessionState(
  previous: PlaybackRuntimeState,
  next: PlaybackRuntimeState,
): PlaybackRuntimeState {
  return {
    ...next,
    availableServers: previous.availableServers,
    isTheaterMode: previous.isTheaterMode,
    isLightsOff: previous.isLightsOff,
    brightnessLevel: previous.brightnessLevel,
    sleepTimerMinutes: previous.sleepTimerMinutes,
    sleepTimerRemainingSeconds: previous.sleepTimerRemainingSeconds,
  };
}
