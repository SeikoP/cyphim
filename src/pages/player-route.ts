import type { ContinueWatchingItem } from "../services/library";
import { appendAndroidOriginToSearchParams, type AndroidNavigationOrigin } from "../lib/android-navigation";
import { getContinueResumeTime, isContinueCompleted } from "../services/continue-progress";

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
  options?: { posterUrl?: string; origin?: AndroidNavigationOrigin | null }
): URLSearchParams {
  const isCompleted = isContinueCompleted(item);
  const resumeTime = getContinueResumeTime(item);
  const params = new URLSearchParams({
    movieSlug: item.movieSlug,
    episodeName: item.episodeName,
    episodeSlug: item.episodeSlug || "",
    movieName: item.movieName,
    posterUrl: options?.posterUrl ?? item.posterUrl,
    resumeAt: String(isCompleted ? 0 : resumeTime),
  });

  if (item.thumbUrl) {
    params.set("thumbUrl", item.thumbUrl);
  }
  if (item.originName) {
    params.set("originName", item.originName);
  }
  if (typeof item.year === "number" && Number.isFinite(item.year)) {
    params.set("year", String(item.year));
  }
  if (item.currentEpisode) {
    params.set("currentEpisode", item.currentEpisode);
  }
  if (item.episodeCurrent) {
    params.set("episodeCurrent", item.episodeCurrent);
  }

  appendResumePlaybackSourceParams(params, item);
  appendAndroidOriginToSearchParams(params, options?.origin);
  if (isCompleted) {
    params.set("completed", "1");
  } else if (resumeTime > 0) {
    params.set("resumeMode", "force");
  }
  return params;
}

export function buildResumePlayerLink(
  item: ContinueWatchingItem,
  options?: { posterUrl?: string; origin?: AndroidNavigationOrigin | null }
): string {
  return `/player?${createResumePlayerSearchParams(item, options).toString()}`;
}
