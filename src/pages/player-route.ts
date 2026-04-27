import type { ContinueWatchingItem } from "../services/library";
import type { AndroidNativePlayerEpisodeRouteTarget } from "../runtime/api/types";

type ResumeSourceFields = Pick<
  ContinueWatchingItem,
  "embedUrl" | "m3u8Url" | "mediaUrl" | "mpegtsUrl"
>;

export function appendResumePlaybackSourceParams(
  params: URLSearchParams,
  item: ResumeSourceFields
): URLSearchParams {
  if (item.embedUrl) {
    params.set("embedUrl", item.embedUrl);
  }
  if (item.m3u8Url) {
    params.set("m3u8Url", item.m3u8Url);
  }
  if (item.mediaUrl) {
    params.set("mediaUrl", item.mediaUrl);
  }
  if (item.mpegtsUrl) {
    params.set("mpegtsUrl", item.mpegtsUrl);
  }

  return params;
}

export function createResumePlayerSearchParams(
  item: ContinueWatchingItem,
  options?: { posterUrl?: string }
): URLSearchParams {
  const params = new URLSearchParams({
    movieSlug: item.movieSlug,
    episodeName: item.episodeName,
    episodeSlug: item.episodeSlug || "",
    movieName: item.movieName,
    posterUrl: options?.posterUrl ?? item.posterUrl,
    resumeAt: String(item.resumeTime ?? item.currentTime),
  });

  return appendResumePlaybackSourceParams(params, item);
}

export function buildResumePlayerLink(
  item: ContinueWatchingItem,
  options?: { posterUrl?: string }
): string {
  return `/player?${createResumePlayerSearchParams(item, options).toString()}`;
}

export function applyEpisodeRouteTargetToSearchParams(
  currentParams: URLSearchParams,
  target: AndroidNativePlayerEpisodeRouteTarget,
  options?: { resumeAt?: number }
): URLSearchParams {
  const next = new URLSearchParams(currentParams);
  next.set("episodeName", target.episodeName);
  next.set("episodeSlug", target.episodeSlug || "");
  next.set("serverName", target.serverName);
  next.set("embedUrl", target.embedUrl || "");
  next.set("m3u8Url", target.m3u8Url || "");
  next.set("mediaUrl", target.mediaUrl || "");
  next.set("mpegtsUrl", target.mpegtsUrl || "");
  next.set("resumeAt", String(options?.resumeAt ?? 0));
  return next;
}
