import type { EpisodeItem } from "../../types/movie";
import { resolveSeasonEpisodeKey } from "../../lib/episode-identity";
import type { PlaybackSourcePreference } from "../../domain/media/playback-sources";
import type { FullscreenOrientationMode, PlaybackRuntimeState, PlayerAspectMode } from "./types";

interface PlaybackSwitchSessionPatchOptions {
  shouldKeepFullscreen: boolean;
  fullscreenOrientationMode: FullscreenOrientationMode;
  fullscreenAspectModeLandscape: PlayerAspectMode;
  fullscreenAspectModePortrait: PlayerAspectMode;
}

export function buildPlaybackSwitchSessionPatch(
  options: PlaybackSwitchSessionPatchOptions
): Partial<PlaybackRuntimeState> {
  const basePatch: Partial<PlaybackRuntimeState> = {
    controlsVisible: !options.shouldKeepFullscreen,
    sidebarOpen: false,
    isCompactControlMenuOpen: false,
    startupIssue: null,
    playerError: null,
  };

  if (!options.shouldKeepFullscreen) {
    return basePatch;
  }

  return {
    ...basePatch,
    isFullscreen: true,
    fullscreenOrientationMode: options.fullscreenOrientationMode,
    playerAspectMode: options.fullscreenOrientationMode === "portrait"
      ? options.fullscreenAspectModePortrait
      : options.fullscreenAspectModeLandscape,
  };
}

interface EpisodeSwitchSearchParamsOptions {
  searchParams: URLSearchParams;
  targetEpisode: EpisodeItem;
  targetServerName: string;
  sourcePreference: PlaybackSourcePreference;
  resumeAt?: number;
  forceResume?: boolean;
}

// Đổi tập phải đổi luôn danh tính tập (episodeKey). Giữ episodeKey cũ sẽ làm tập mới
// đọc/ghi tiến độ của tập trước (vd. nhảy tới mốc kết thúc của tập vừa xem xong).
export function buildEpisodeSwitchSearchParams(options: EpisodeSwitchSearchParamsOptions): URLSearchParams {
  const { searchParams, targetEpisode, targetServerName, sourcePreference } = options;
  const next = new URLSearchParams(searchParams);
  next.set("m3u8Url", targetEpisode.link_m3u8 || "");
  next.set("embedUrl", targetEpisode.link_embed || "");
  next.delete("mpegtsUrl");
  next.delete("mediaUrl");
  next.set("episodeName", targetEpisode.name);
  next.set("episodeSlug", targetEpisode.slug || "");
  const nextEpisodeKey = resolveTargetEpisodeKey(targetEpisode, searchParams);
  if (nextEpisodeKey) {
    next.set("episodeKey", nextEpisodeKey);
  } else {
    next.delete("episodeKey");
  }
  next.set("serverName", targetServerName);
  next.set("sourcePreference", sourcePreference);
  next.delete("completed");

  const nextResumeAt = Math.max(0, Math.floor(options.resumeAt ?? 0));
  if (options.forceResume && nextResumeAt > 0) {
    next.set("resumeAt", String(nextResumeAt));
    next.set("resumeMode", "force");
  } else {
    next.set("resumeAt", "0");
    next.delete("resumeMode");
  }
  return next;
}

// Giữ cùng định dạng key với link mở từ trang chi tiết (season-N:tap-x) để tiến độ không bị tách đôi.
function resolveTargetEpisodeKey(targetEpisode: EpisodeItem, searchParams: URLSearchParams): string {
  const rawSeason = searchParams.get("seasonNumber");
  const seasonNumber = rawSeason === null || rawSeason === "" ? undefined : Number(rawSeason);
  return resolveSeasonEpisodeKey(targetEpisode.name, targetEpisode.slug, seasonNumber)
    || targetEpisode.episodeKey
    || "";
}
