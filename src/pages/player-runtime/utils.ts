import type { ContinueWatchingItem } from "../../services/library";
import type { AppRuntimeStatus } from "../../runtime/status/runtime-status";
import type { FullscreenOrientationMode, PlayerKind, TapZone } from "./types";
import { readAndroidOriginFromSearchParams, type AndroidNavigationOrigin } from "../../lib/android-navigation";
import type { PlaybackSourcePreference } from "../../domain/media/playback-sources";
import { getContinueResumeTime, isContinueCompleted } from "../../services/continue-progress";

export type HlsErrorDataLike = {
  type?: unknown;
  details?: string;
  fatal?: boolean;
  response?: { code?: unknown; text?: unknown };
  error?: unknown;
  reason?: unknown;
};

export type ScreenOrientationWithControls = ScreenOrientation & {
  lock?: (orientation: string) => Promise<void>;
  unlock?: () => void;
};

export interface PlaybackRouteState {
  embedUrl: string;
  m3u8Url: string;
  mpegtsUrl: string;
  mediaUrl: string;
  sourcePreference: PlaybackSourcePreference;
  resumeAt: number;
  movieSlug: string;
  canonicalMovieKey: string;
  seasonNumber?: number;
  episodeKey?: string;
  movieName: string;
  posterUrl: string;
  thumbUrl: string;
  originName: string;
  year: number;
  currentEpisode: string;
  episodeCurrent: string;
  episodeName: string;
  episodeSlug: string;
  serverName: string;
  completedResume: boolean;
  forceResume: boolean;
  origin: AndroidNavigationOrigin | null;
}

export function createPlaybackRouteState(searchParams: URLSearchParams): PlaybackRouteState {
  return {
    embedUrl: searchParams.get("embedUrl") || "",
    m3u8Url: searchParams.get("m3u8Url") || "",
    mpegtsUrl: searchParams.get("mpegtsUrl") || "",
    mediaUrl: searchParams.get("mediaUrl") || "",
    sourcePreference: searchParams.get("sourcePreference") === "embed" ? "embed" : "direct",
    resumeAt: Number(searchParams.get("resumeAt") || "0"),
    movieSlug: searchParams.get("movieSlug") || "unknown",
    canonicalMovieKey: searchParams.get("canonicalMovieKey") || "",
    seasonNumber: parseSeasonNumberParam(searchParams.get("seasonNumber")),
    episodeKey: searchParams.get("episodeKey") || "",
    movieName: searchParams.get("movieName") || (searchParams.get("movieSlug") || "unknown"),
    posterUrl: searchParams.get("posterUrl") || "",
    thumbUrl: searchParams.get("thumbUrl") || "",
    originName: searchParams.get("originName") || "",
    year: Number(searchParams.get("year") || "0") || 0,
    currentEpisode: searchParams.get("currentEpisode") || "",
    episodeCurrent: searchParams.get("episodeCurrent") || "",
    episodeName: searchParams.get("episodeName") || "tap-1",
    episodeSlug: searchParams.get("episodeSlug") || "",
    serverName: searchParams.get("serverName") || "",
    completedResume: searchParams.get("completed") === "1",
    forceResume: searchParams.get("resumeMode") === "force",
    origin: readAndroidOriginFromSearchParams(searchParams),
  };
}

// Link không có mùa vẫn mang `seasonNumber=` rỗng; Number("") = 0 sẽ biến thành "mùa 0".
function parseSeasonNumberParam(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === "") return undefined;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : undefined;
}

export function isAndroidCompactRuntime(runtimeStatus: AppRuntimeStatus | null): boolean {
  return runtimeStatus?.config.uiProfile === "android-compact";
}

export function isVideoPlayerKind(kind: PlayerKind): boolean {
  return kind === "hls" || kind === "media" || kind === "mpegts";
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Mép trên khi toàn màn hình dành cho thao tác vuốt thanh trạng thái của hệ thống.
 * Khung phát nhỏ không có vùng này, nếu không gần nửa trên của video sẽ không nhận chạm.
 */
export function isInSystemEdgeZone(clientY: number, rect: DOMRect, isFullscreen: boolean): boolean {
  if (!isFullscreen) return false;
  return clientY - rect.top <= Math.max(72, Math.min(rect.height * 0.12, 120));
}

export function getTapZone(clientX: number, rect: DOMRect): TapZone {
  const relativeX = clientX - rect.left;
  if (relativeX <= rect.width * 0.32) return "left";
  if (relativeX >= rect.width * 0.68) return "right";
  return "center";
}

export function resolveFullscreenOrientationModeFromEnvironment(options?: {
  orientationType?: string | null;
  viewportWidth?: number;
  viewportHeight?: number;
}): FullscreenOrientationMode {
  const orientationType = options?.orientationType;
  if (typeof orientationType === "string") {
    if (orientationType.startsWith("portrait")) return "portrait";
    if (orientationType.startsWith("landscape")) return "landscape";
  }

  const viewportWidth = options?.viewportWidth ?? (typeof window === "undefined" ? 0 : window.innerWidth);
  const viewportHeight = options?.viewportHeight ?? (typeof window === "undefined" ? 0 : window.innerHeight);
  return viewportWidth >= viewportHeight ? "landscape" : "portrait";
}

export function getScreenOrientationControls(): ScreenOrientationWithControls | null {
  if (typeof screen === "undefined" || !screen.orientation) return null;
  return screen.orientation as ScreenOrientationWithControls;
}

export function getHlsErrorText(data: HlsErrorDataLike): string {
  const rawError = (data as { error?: unknown }).error;
  if (typeof rawError === "string" && rawError.trim()) return rawError.trim();
  const reason = (data as { reason?: unknown }).reason;
  if (typeof reason === "string" && reason.trim()) return reason.trim();
  const response = data.response as { code?: unknown; text?: unknown } | undefined;
  if (response && typeof response.code === "number") return `HTTP ${response.code}`;
  if (response && typeof response.text === "string" && response.text.trim()) return response.text.trim();
  return data.details || "Lỗi phát HLS";
}

export function pickNewestProgress(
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
    const leftResume = left.resumeTime ?? left.currentTime;
    const rightResume = right.resumeTime ?? right.currentTime;
    if (Math.abs(leftResume - rightResume) > 5) return rightResume - leftResume;
    if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt;
    return rightResume - leftResume;
  })[0];
}

// Tập đã xem xong (hoặc còn <= vài giây) thì mở lại phải phát từ đầu, không được nhảy tới mốc kết thúc.
export function getPlaybackResumeTime(item: ContinueWatchingItem): number {
  return isContinueCompleted(item) ? 0 : getContinueResumeTime(item);
}
