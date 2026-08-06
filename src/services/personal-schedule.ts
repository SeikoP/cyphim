import type { Movie } from "../types/movie";
import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import type { ContinueWatchingItem } from "./library";
import { requestTmdbSchedule } from "./tmdb-client";

const SCHEDULE_CACHE_PREFIX = "tmdb_personal_schedule_v1_";
const SCHEDULE_CACHE_TTL = 6 * 60 * 60 * 1000;
const MAX_SCHEDULE_CANDIDATES = 20;

export interface PersonalScheduleCandidate {
  id: number;
  movieSlug: string;
  title: string;
  posterUrl: string;
  scheduleRevision?: string;
}

export interface PersonalScheduleEpisode {
  episodeNumber: number;
  seasonNumber: number;
  airDate: string;
}

export interface PersonalScheduleEntry extends PersonalScheduleCandidate {
  nextEpisode: PersonalScheduleEpisode;
}

interface TmdbScheduleResult {
  id: number;
  name: string;
  nextEpisode: PersonalScheduleEpisode | null;
}

function readTmdbId(value?: string): number | null {
  const match = value?.match(/^tmdb:(\d+)$/);
  return match ? Number(match[1]) : null;
}

function readScheduleRevision(value: {
  current_episode?: string;
  episode_current?: string;
  currentEpisode?: string;
  episodeCurrent?: string;
  episodeKey?: string;
  episodeName?: string;
}): string | undefined {
  return value.episodeKey
    || value.currentEpisode
    || value.episodeCurrent
    || value.current_episode
    || value.episode_current
    || value.episodeName;
}

function favoriteCandidate(movie: Movie): PersonalScheduleCandidate | null {
  if (movie.tmdb?.type !== "tv" || !movie.tmdb.id) return null;
  const id = Number(movie.tmdb.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return {
    id,
    movieSlug: movie.slug,
    title: movie.name || movie.origin_name || movie.original_name || movie.slug,
    posterUrl: movie.poster_url || movie.thumb_url || "",
    scheduleRevision: readScheduleRevision(movie),
  };
}

function historyCandidate(item: ContinueWatchingItem): PersonalScheduleCandidate | null {
  const id = readTmdbId(item.canonicalMovieKey);
  if (!id) return null;
  return {
    id,
    movieSlug: item.movieSlug,
    title: item.movieName || item.movieSlug,
    posterUrl: item.posterUrl || item.thumbUrl || "",
    scheduleRevision: readScheduleRevision(item),
  };
}

export function collectPersonalScheduleCandidates(
  favorites: Movie[],
  continueItems: ContinueWatchingItem[],
): PersonalScheduleCandidate[] {
  const byId = new Map<number, PersonalScheduleCandidate>();
  [...continueItems.map(historyCandidate), ...favorites.map(favoriteCandidate)].forEach((candidate) => {
    if (candidate && !byId.has(candidate.id)) byId.set(candidate.id, candidate);
  });
  return Array.from(byId.values()).slice(0, MAX_SCHEDULE_CANDIDATES);
}

export async function getPersonalSchedule(
  favorites: Movie[],
  continueItems: ContinueWatchingItem[],
): Promise<PersonalScheduleEntry[]> {
  const candidates = collectPersonalScheduleCandidates(favorites, continueItems);
  if (candidates.length === 0) return [];

  const cacheKey = `${SCHEDULE_CACHE_PREFIX}${candidates
    .map((candidate) => `${candidate.id}:${encodeURIComponent(candidate.scheduleRevision || "")}`)
    .sort()
    .join("_")}`;
  const cached = readRuntimeCache<PersonalScheduleEntry[]>(cacheKey, SCHEDULE_CACHE_TTL);
  if (cached) return cached;

  const response = await requestTmdbSchedule<{ results: TmdbScheduleResult[] }>(candidates.map((candidate) => candidate.id));
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const entries = response.results.flatMap((result) => {
    const candidate = candidateById.get(result.id);
    if (!candidate || !result.nextEpisode?.airDate) return [];
    return [{ ...candidate, nextEpisode: result.nextEpisode }];
  }).sort((left, right) => left.nextEpisode.airDate.localeCompare(right.nextEpisode.airDate));

  writeRuntimeCache(cacheKey, entries);
  return entries;
}
