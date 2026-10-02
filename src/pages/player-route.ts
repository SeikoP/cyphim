import type { ContinueWatchingItem } from "../services/library";
import { appendAndroidOriginToSearchParams, type AndroidNavigationOrigin } from "../lib/android-navigation";
import { getContinueResumeTime, isContinueCompleted } from "../services/continue-progress";
import type { EpisodeItem } from "../types/movie";
import type { PlaybackSourcePreference } from "../domain/media/playback-sources";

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
    episodeKey: item.episodeKey || "",
    seasonNumber: typeof item.seasonNumber === "number" ? String(item.seasonNumber) : "",
    movieName: item.movieName,
    posterUrl: options?.posterUrl ?? item.posterUrl,
    resumeAt: String(isCompleted ? 0 : resumeTime),
  });

  if (item.canonicalMovieKey) {
    params.set("canonicalMovieKey", item.canonicalMovieKey);
  }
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
  if (item.sourcePreference) {
    params.set("sourcePreference", item.sourcePreference);
  }
  appendAndroidOriginToSearchParams(params, options?.origin);
  if (isCompleted) {
    params.set("completed", "1");
  } else if (resumeTime > 0) {
    params.set("resumeMode", "force");
  }
  return params;
}

export interface EpisodePlayerRouteInput {
  movieSlug: string;
  canonicalMovieKey?: string;
  seasonNumber?: number;
  episodeKey?: string;
  movieName: string;
  posterUrl: string;
  thumbUrl?: string;
  originName?: string;
  year?: number;
  currentEpisode?: string;
  episodeCurrent?: string;
  serverName: string;
  episode: EpisodeItem;
  sourcePreference?: PlaybackSourcePreference;
  resumeAt?: number;
  completed?: boolean;
  origin?: AndroidNavigationOrigin | null;
}

export function createEpisodePlayerSearchParams(input: EpisodePlayerRouteInput): URLSearchParams {
  const params = new URLSearchParams({
    movieSlug: input.movieSlug,
    movieName: input.movieName,
    posterUrl: input.posterUrl,
    episodeName: input.episode.name,
    episodeSlug: input.episode.slug || "",
    episodeKey: input.episodeKey || input.episode.episodeKey || "",
    seasonNumber: typeof input.seasonNumber === "number" ? String(input.seasonNumber) : "",
    serverName: input.serverName,
  });

  if (input.thumbUrl) {
    params.set("thumbUrl", input.thumbUrl);
  }
  if (input.canonicalMovieKey) {
    params.set("canonicalMovieKey", input.canonicalMovieKey);
  }
  if (input.originName) {
    params.set("originName", input.originName);
  }
  if (typeof input.year === "number" && Number.isFinite(input.year)) {
    params.set("year", String(input.year));
  }
  if (input.currentEpisode) {
    params.set("currentEpisode", input.currentEpisode);
  }
  if (input.episodeCurrent) {
    params.set("episodeCurrent", input.episodeCurrent);
  }

  appendResumePlaybackSourceParams(params, {
    embedUrl: input.episode.link_embed || input.episode.embed,
    m3u8Url: input.episode.link_m3u8 || input.episode.m3u8,
    mediaUrl: "",
    mpegtsUrl: "",
  });
  if (input.sourcePreference) {
    params.set("sourcePreference", input.sourcePreference);
  }
  appendAndroidOriginToSearchParams(params, input.origin);

  if (input.completed) {
    params.set("completed", "1");
    params.set("resumeAt", "0");
    params.delete("resumeMode");
  } else if (typeof input.resumeAt === "number" && input.resumeAt > 0) {
    params.set("resumeAt", String(input.resumeAt));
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

export function buildEpisodePlayerLink(input: EpisodePlayerRouteInput): string {
  return `/player?${createEpisodePlayerSearchParams(input).toString()}`;
}
