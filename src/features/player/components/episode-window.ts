import { normalizeEpisodeKey } from "../../../lib/episode-identity";
import type { EpisodeItem } from "../../../types/movie";

export const ANDROID_EPISODE_WINDOW_SIZE = 18;
export const ANDROID_EPISODE_RANGE_SIZE = 50;
export const ANDROID_INLINE_EPISODE_RANGE_SIZE = 20;
export const ANDROID_LARGE_EPISODE_THRESHOLD = 24;

export function clampEpisodeWindowStart(totalEpisodes: number, windowSize: number, requestedStart: number): number {
  if (totalEpisodes <= 0) return 0;
  const safeWindowSize = Math.max(1, windowSize);
  return Math.min(
    Math.max(0, requestedStart),
    Math.max(0, totalEpisodes - safeWindowSize)
  );
}

export function getEpisodeWindowStartForIndex(
  totalEpisodes: number,
  currentEpisodeIndex: number,
  windowSize: number
): number {
  if (totalEpisodes <= windowSize) return 0;
  if (currentEpisodeIndex < 0) return 0;
  return clampEpisodeWindowStart(
    totalEpisodes,
    windowSize,
    currentEpisodeIndex - Math.floor(windowSize / 2)
  );
}

export function buildEpisodeRanges(totalEpisodes: number, rangeSize = ANDROID_EPISODE_RANGE_SIZE): Array<{ start: number; end: number }> {
  if (totalEpisodes <= 0) return [];
  return Array.from({ length: Math.ceil(totalEpisodes / rangeSize) }, (_, index) => {
    const start = index * rangeSize;
    return {
      start,
      end: Math.min(totalEpisodes, start + rangeSize),
    };
  });
}

export function findCurrentEpisodeIndex(items: EpisodeItem[], episodeName: string, episodeSlug: string): number {
  const routeKey = normalizeEpisodeKey(episodeName, episodeSlug);
  return items.findIndex((episode) => {
    const episodeKey = episode.episodeKey || normalizeEpisodeKey(episode.name, episode.slug);
    return (
      (episode.slug && episode.slug === episodeSlug) ||
      (routeKey && episodeKey === routeKey) ||
      episode.name === episodeName
    );
  });
}
