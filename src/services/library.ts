import type { Movie } from "../types/movie";
import type { PlaybackSourcePreference } from "../domain/media/playback-sources";
import { normalizeEpisodeKey } from "../lib/episode-identity";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import { getContinueResumeTime, isContinueNearEnd } from "./continue-progress";
import { watchHistoryIdentity } from "./watch-history-domain";

export const FAVORITES_STORAGE_KEY = "cyphim_favorites_v1";
export const CONTINUE_STORAGE_KEY = "cyphim_continue_v1";
export const LIBRARY_UPDATED_EVENT = "cyphim:library-updated";

export type PlaybackProgressSource =
  | "direct"
  | "estimated"
  | "hls"
  | "mpegts"
  | "embed"
  | "media"
  | "native"
  | "offline";

export interface ContinueWatchingItem {
  movieSlug: string;
  canonicalMovieKey?: string;
  seasonNumber?: number;
  movieName: string;
  posterUrl: string;
  thumbUrl?: string;
  originName?: string;
  year?: number;
  currentEpisode?: string;
  episodeCurrent?: string;
  episodeName: string;
  episodeSlug?: string;
  episodeKey?: string;
  embedUrl?: string;
  m3u8Url?: string;
  mediaUrl?: string;
  mpegtsUrl?: string;
  sourcePreference?: PlaybackSourcePreference;
  currentTime: number;
  resumeTime?: number;
  duration: number;
  progressSource?: PlaybackProgressSource;
  subtitleLangUsed?: string;
  qualityWatched?: string;
  deviceName?: string;
  deviceId?: string;
  sessionId?: string;
  progressVersion?: number;
  lastCheckpointAt?: number;
  completedAt?: number;
  deletedAt?: number;
  updatedAt: number;
}

export function resolveContinueEpisodeKey(episodeName: string, episodeSlug?: string): string {
  return normalizeEpisodeKey(episodeName, episodeSlug) || (episodeSlug && episodeSlug.trim() ? episodeSlug.trim() : episodeName);
}

function isSameEpisode(
  item: Pick<ContinueWatchingItem, "episodeName" | "episodeSlug" | "episodeKey" | "movieSlug" | "canonicalMovieKey">,
  movieSlug: string,
  episodeName: string,
  episodeSlug?: string,
  episodeKey?: string,
  canonicalMovieKey?: string
): boolean {
  const itemEpisodeKey = item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug);
  const targetEpisodeKey = episodeKey || resolveContinueEpisodeKey(episodeName, episodeSlug);
  const itemMovieKey = item.canonicalMovieKey || item.movieSlug;
  const targetMovieKey = canonicalMovieKey || movieSlug;
  if (itemMovieKey && itemMovieKey !== targetMovieKey) return false;
  if (item.episodeKey && episodeKey) {
    return itemEpisodeKey === targetEpisodeKey;
  }
  if ((item.episodeKey && !item.episodeSlug) || (episodeKey && !episodeSlug)) {
    return itemEpisodeKey === targetEpisodeKey;
  }

  const targetKey = resolveContinueEpisodeKey(episodeName, episodeSlug);
  const itemKey = resolveContinueEpisodeKey(item.episodeName, item.episodeSlug);
  if (targetKey && itemKey && targetKey === itemKey) return true;

  if (episodeSlug && item.episodeSlug) {
    return item.episodeSlug === episodeSlug;
  }

  return item.episodeName === episodeName;
}

interface ContinueWatchingMergeOptions {
  allowProgressReset?: boolean;
}

function getContinueProgressTime(item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime"> | undefined): number {
  return Math.max(item?.currentTime ?? 0, item?.resumeTime ?? 0);
}

function shouldTreatIncomingAsReplayReset(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem,
  options: ContinueWatchingMergeOptions = {}
): boolean {
  if (!existing) return false;

  const incomingProgress = getContinueProgressTime(incoming);
  const existingProgress = getContinueProgressTime(existing);
  if (!(incomingProgress >= 5 && incomingProgress + 5 < existingProgress)) {
    return false;
  }

  const incomingSessionId = incoming.sessionId?.trim();
  const existingSessionId = existing.sessionId?.trim();
  if (incomingSessionId && existingSessionId && incomingSessionId === existingSessionId) {
    return false;
  }

  return Boolean(options.allowProgressReset);
}

function resolveMergedCurrentTime(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem,
  options: ContinueWatchingMergeOptions = {}
): number {
  if (shouldTreatIncomingAsReplayReset(existing, incoming, options)) {
    return getContinueProgressTime(incoming);
  }

  return Math.max(getContinueProgressTime(incoming), getContinueProgressTime(existing));
}

function resolveMergedResumeTime(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem,
  options: ContinueWatchingMergeOptions = {}
): number {
  if (shouldTreatIncomingAsReplayReset(existing, incoming, options)) {
    return getContinueProgressTime(incoming);
  }

  return Math.max(getContinueProgressTime(incoming), getContinueProgressTime(existing));
}

function resolveMergedDuration(existing: ContinueWatchingItem | undefined, incoming: ContinueWatchingItem): number {
  return Math.max(incoming.duration, existing?.duration ?? 0);
}

function resolveMergedProgressVersion(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem,
  options: ContinueWatchingMergeOptions = {}
): number | undefined {
  if (shouldTreatIncomingAsReplayReset(existing, incoming, options)) {
    return incoming.progressVersion;
  }

  return Math.max(incoming.progressVersion ?? 0, existing?.progressVersion ?? 0) || undefined;
}

function resolveMergedLastCheckpointAt(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem,
  options: ContinueWatchingMergeOptions = {}
): number | undefined {
  if (shouldTreatIncomingAsReplayReset(existing, incoming, options)) {
    return Math.max(incoming.lastCheckpointAt ?? 0, incoming.updatedAt || 0) || undefined;
  }

  return Math.max(incoming.lastCheckpointAt ?? 0, existing?.lastCheckpointAt ?? 0) || undefined;
}

function resolveMergedCompletedAt(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem,
  options: ContinueWatchingMergeOptions = {}
): number | undefined {
  if (shouldTreatIncomingAsReplayReset(existing, incoming, options)) {
    return incoming.completedAt;
  }

  return incoming.completedAt || existing?.completedAt;
}

function shouldReplaceContinueItem(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem
): boolean {
  if (!existing) return true;

  const incomingResume = getContinueResumeTime(incoming);
  const existingResume = getContinueResumeTime(existing);
  const incomingHasMeaningfulData = incoming.updatedAt > 0 || incomingResume > 0 || incoming.duration > 0;
  if (!incomingHasMeaningfulData) return false;

  const incomingHasNewerTimestamp = incoming.updatedAt > existing.updatedAt;
  const incomingHasOlderTimestamp = incoming.updatedAt < existing.updatedAt;
  const existingHasUsefulProgress = existingResume >= 5 && !isContinueNearEnd(existing);
  const incomingHasUsefulProgress = incomingResume >= 5 && !isContinueNearEnd(incoming);

  if (incomingHasNewerTimestamp) {
    return true;
  }

  if (incomingHasOlderTimestamp) {
    return false;
  }

  if (incomingResume > existingResume) {
    return true;
  }

  if (incomingResume < existingResume && existingHasUsefulProgress) {
    return false;
  }

  if (incomingHasUsefulProgress !== existingHasUsefulProgress) {
    return incomingHasUsefulProgress;
  }

  return incoming.duration >= existing.duration;
}

function readJson<T>(key: string, fallback: T): T {
  return safeLocalStorageGet(getScopedStorageKey(key), fallback);
}

function writeJson<T>(key: string, value: T) {
  safeLocalStorageSet(getScopedStorageKey(key), value);
  emitLibraryUpdated();
}

function emitLibraryUpdated(): void {
  window.dispatchEvent(new CustomEvent(LIBRARY_UPDATED_EVENT));
}

export function getFavorites(): Movie[] {
  return readJson<Movie[]>(FAVORITES_STORAGE_KEY, []);
}

export function setFavorites(items: Movie[]) {
  writeJson(FAVORITES_STORAGE_KEY, items.slice(0, 80));
}

export function mergeFavorites(localItems: Movie[], cloudItems: Movie[]): Movie[] {
  const map = new Map<string, Movie>();

  for (const movie of cloudItems) {
    if (movie?.slug) map.set(movie.slug, movie);
  }

  for (const movie of localItems) {
    if (!movie?.slug) continue;
    const existing = map.get(movie.slug);
    map.set(movie.slug, {
      ...existing,
      ...movie,
      // Giữ poster/thumb nào có dữ liệu đầy đủ hơn.
      poster_url: movie.poster_url || existing?.poster_url,
      thumb_url: movie.thumb_url || existing?.thumb_url,
    });
  }

  return Array.from(map.values()).slice(0, 80);
}

export function isFavorite(slug: string): boolean {
  return getFavorites().some((movie) => movie.slug === slug);
}

export function toggleFavorite(movie: Movie): boolean {
  const favorites = getFavorites();
  const exists = favorites.some((item) => item.slug === movie.slug);

  if (exists) {
    writeJson(
      FAVORITES_STORAGE_KEY,
      favorites.filter((item) => item.slug !== movie.slug)
    );
    return false;
  }

  const minimal: Movie = {
    slug: movie.slug,
    name: movie.name,
    origin_name: movie.origin_name,
    original_name: movie.original_name,
    poster_url: movie.poster_url,
    thumb_url: movie.thumb_url,
    year: movie.year,
    quality: movie.quality,
    lang: movie.lang,
    time: movie.time,
    current_episode: movie.current_episode,
    episode_current: movie.episode_current,
    total_episodes: movie.total_episodes,
    category: movie.category,
    country: movie.country,
    tmdb: movie.tmdb,
    canonicalMovieKey: movie.canonicalMovieKey,
  };

  writeJson(FAVORITES_STORAGE_KEY, [minimal, ...favorites].slice(0, 80));
  return true;
}

export function removeFavoriteBySlug(slug: string): boolean {
  const favorites = getFavorites();
  const exists = favorites.some((movie) => movie.slug === slug);
  if (!exists) return false;

  writeJson(
    FAVORITES_STORAGE_KEY,
    favorites.filter((movie) => movie.slug !== slug)
  );
  return true;
}

export function getContinueWatching(): ContinueWatchingItem[] {
  const items = readJson<ContinueWatchingItem[]>(CONTINUE_STORAGE_KEY, []);
  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getLatestContinueWatchingByMovie(): ContinueWatchingItem[] {
  const latestByMovie = new Map<string, ContinueWatchingItem>();

  for (const item of getContinueWatching()) {
    const existing = latestByMovie.get(item.movieSlug);
    if (!existing) {
      latestByMovie.set(item.movieSlug, item);
      continue;
    }

    const itemResume = getContinueResumeTime(item);
    const existingResume = getContinueResumeTime(existing);
    const itemIsNewer =
      item.updatedAt > existing.updatedAt ||
      (item.updatedAt === existing.updatedAt && itemResume > existingResume);

    if (itemIsNewer) {
      latestByMovie.set(item.movieSlug, item);
    }
  }

  return Array.from(latestByMovie.values()).filter((item) => !isContinueNearEnd(item)).sort((a, b) => {
    if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
    return getContinueResumeTime(b) - getContinueResumeTime(a);
  });
}

function areContinueWatchingItemsEqual(a: ContinueWatchingItem, b: ContinueWatchingItem): boolean {
  return a.movieSlug === b.movieSlug &&
    a.canonicalMovieKey === b.canonicalMovieKey &&
    a.seasonNumber === b.seasonNumber &&
    a.movieName === b.movieName &&
    a.posterUrl === b.posterUrl &&
    a.thumbUrl === b.thumbUrl &&
    a.originName === b.originName &&
    a.year === b.year &&
    a.currentEpisode === b.currentEpisode &&
    a.episodeCurrent === b.episodeCurrent &&
    a.episodeName === b.episodeName &&
    a.episodeSlug === b.episodeSlug &&
    a.episodeKey === b.episodeKey &&
    a.embedUrl === b.embedUrl &&
    a.m3u8Url === b.m3u8Url &&
    a.mediaUrl === b.mediaUrl &&
    a.mpegtsUrl === b.mpegtsUrl &&
    a.sourcePreference === b.sourcePreference &&
    a.currentTime === b.currentTime &&
    a.resumeTime === b.resumeTime &&
    a.duration === b.duration &&
    a.progressSource === b.progressSource &&
    a.subtitleLangUsed === b.subtitleLangUsed &&
    a.qualityWatched === b.qualityWatched &&
    a.deviceName === b.deviceName &&
    a.deviceId === b.deviceId &&
    a.sessionId === b.sessionId &&
    a.progressVersion === b.progressVersion &&
    a.lastCheckpointAt === b.lastCheckpointAt &&
    a.completedAt === b.completedAt &&
    a.deletedAt === b.deletedAt &&
    a.updatedAt === b.updatedAt;
}

function areContinueWatchingListsEqual(a: ContinueWatchingItem[], b: ContinueWatchingItem[]): boolean {
  return a.length === b.length && a.every((item, index) => areContinueWatchingItemsEqual(item, b[index]));
}

export function setContinueWatching(items: ContinueWatchingItem[]) {
  const normalized = [...items]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 60);

  const current = readJson<ContinueWatchingItem[]>(CONTINUE_STORAGE_KEY, [])
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 60);
  if (areContinueWatchingListsEqual(current, normalized)) {
    return;
  }

  writeJson(CONTINUE_STORAGE_KEY, normalized);
}

export function mergeContinueWatching(localItems: ContinueWatchingItem[], cloudItems: ContinueWatchingItem[]): ContinueWatchingItem[] {
  const map = new Map<string, ContinueWatchingItem>();

  const upsert = (item: ContinueWatchingItem) => {
    let key = watchHistoryIdentity({
      movieSlug: item.movieSlug,
      canonicalMovieKey: item.canonicalMovieKey,
      episodeKey: item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug),
    });
    for (const [existingKey, existingItem] of map.entries()) {
      if (isSameEpisode(existingItem, item.movieSlug, item.episodeName, item.episodeSlug, item.episodeKey, item.canonicalMovieKey)) {
        key = existingKey;
        break;
      }
    }
    const existing = map.get(key);
    if (!shouldReplaceContinueItem(existing, item)) return;

    map.set(key, {
      ...existing,
      ...item,
      posterUrl: item.posterUrl || existing?.posterUrl || "",
      thumbUrl: item.thumbUrl || existing?.thumbUrl || "",
      originName: item.originName || existing?.originName || "",
      year: item.year || existing?.year,
      currentEpisode: item.currentEpisode || existing?.currentEpisode || "",
      episodeCurrent: item.episodeCurrent || existing?.episodeCurrent || "",
      movieName: item.movieName || existing?.movieName || item.movieSlug,
      canonicalMovieKey: item.canonicalMovieKey || existing?.canonicalMovieKey,
      seasonNumber: item.seasonNumber ?? existing?.seasonNumber,
      episodeKey: item.episodeKey || existing?.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug),
      episodeSlug: item.episodeSlug || existing?.episodeSlug,
      embedUrl: item.embedUrl || existing?.embedUrl,
      m3u8Url: item.m3u8Url || existing?.m3u8Url,
      mediaUrl: item.mediaUrl || existing?.mediaUrl,
      mpegtsUrl: item.mpegtsUrl || existing?.mpegtsUrl,
      sourcePreference: item.sourcePreference || existing?.sourcePreference,
      currentTime: resolveMergedCurrentTime(existing, item),
      resumeTime: resolveMergedResumeTime(existing, item),
      duration: resolveMergedDuration(existing, item),
      progressSource: item.progressSource || existing?.progressSource,
      subtitleLangUsed: item.subtitleLangUsed || existing?.subtitleLangUsed,
      qualityWatched: item.qualityWatched || existing?.qualityWatched,
      deviceName: item.deviceName || existing?.deviceName,
      deviceId: item.deviceId || existing?.deviceId,
      sessionId: item.sessionId || existing?.sessionId,
      progressVersion: resolveMergedProgressVersion(existing, item),
      lastCheckpointAt: resolveMergedLastCheckpointAt(existing, item),
      completedAt: resolveMergedCompletedAt(existing, item),
    });
  };

  localItems.forEach(upsert);
  cloudItems.forEach(upsert);

  return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60);
}

export function upsertContinueWatching(item: ContinueWatchingItem, options?: { forceKeep?: boolean; allowProgressReset?: boolean }) {
  const existing = getContinueWatching().find(
    (entry) => isSameEpisode(entry, item.movieSlug, item.episodeName, item.episodeSlug, item.episodeKey, item.canonicalMovieKey)
  );

  const normalizedItem: ContinueWatchingItem = {
    ...item,
    // Giữ poster/link cũ nếu payload mới thiếu để tránh thẻ "Xem tiếp" bị mất ảnh.
    posterUrl: item.posterUrl || existing?.posterUrl || "",
    thumbUrl: item.thumbUrl || existing?.thumbUrl || "",
    originName: item.originName || existing?.originName || "",
    year: item.year || existing?.year,
    currentEpisode: item.currentEpisode || existing?.currentEpisode || "",
    episodeCurrent: item.episodeCurrent || existing?.episodeCurrent || "",
    canonicalMovieKey: item.canonicalMovieKey || existing?.canonicalMovieKey,
    seasonNumber: item.seasonNumber ?? existing?.seasonNumber,
    embedUrl: item.embedUrl || existing?.embedUrl,
    m3u8Url: item.m3u8Url || existing?.m3u8Url,
    mediaUrl: item.mediaUrl || existing?.mediaUrl,
    mpegtsUrl: item.mpegtsUrl || existing?.mpegtsUrl,
    sourcePreference: item.sourcePreference || existing?.sourcePreference,
    movieName: item.movieName || existing?.movieName || item.movieSlug,
    episodeKey: item.episodeKey || existing?.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug),
    currentTime: resolveMergedCurrentTime(existing, item, options),
    resumeTime: resolveMergedResumeTime(existing, item, options),
    duration: resolveMergedDuration(existing, item),
    progressVersion: resolveMergedProgressVersion(existing, item, options),
    lastCheckpointAt: resolveMergedLastCheckpointAt(existing, item, options),
    completedAt: resolveMergedCompletedAt(existing, item, options),
  };

  const list = getContinueWatching().filter(
    (entry) => !isSameEpisode(entry, item.movieSlug, item.episodeName, item.episodeSlug, item.episodeKey, item.canonicalMovieKey)
  );

  const nearEnd = isContinueNearEnd(normalizedItem);
  if (!options?.forceKeep && normalizedItem.currentTime < 5) {
    setContinueWatching(list.slice(0, 60));
    return;
  }

  if (!options?.forceKeep && nearEnd) {
    const completedMovieKey = item.canonicalMovieKey || item.movieSlug;
    setContinueWatching(list.filter((entry) => (entry.canonicalMovieKey || entry.movieSlug) !== completedMovieKey).slice(0, 60));
    return;
  }

  if (!shouldReplaceContinueItem(existing, normalizedItem)) {
    return;
  }

  setContinueWatching([normalizedItem, ...list].slice(0, 60));
}

export function findContinueWatchingItem(
  movieSlug: string,
  episodeName: string,
  episodeSlug?: string,
  canonicalMovieKey?: string,
  episodeKey?: string
): ContinueWatchingItem | null {
  const items = getContinueWatching();
  const exact = items.find((item) =>
    isSameEpisode(item, movieSlug, episodeName, episodeSlug, episodeKey, canonicalMovieKey)
  );
  if (exact || !episodeKey || !episodeKey.includes(":")) return exact || null;

  const legacyEpisodeKey = resolveContinueEpisodeKey(episodeName, episodeSlug);
  return items.find((item) =>
    item.movieSlug === movieSlug
    && (item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)) === legacyEpisodeKey
  ) || null;
}

export function removeContinueWatching(movieSlug: string, episodeName: string, episodeSlug?: string) {
  const list = getContinueWatching().filter(
    (entry) => !isSameEpisode(entry, movieSlug, episodeName, episodeSlug)
  );
  writeJson(CONTINUE_STORAGE_KEY, list);
}

export function clearContinueWatchingSourceCache() {
  const sanitized = getContinueWatching().map((item) => ({
    ...item,
    embedUrl: "",
    m3u8Url: "",
    mediaUrl: "",
    mpegtsUrl: "",
  }));
  writeJson(CONTINUE_STORAGE_KEY, sanitized);
}

export function onLibraryUpdated(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === FAVORITES_STORAGE_KEY || event.key === CONTINUE_STORAGE_KEY) {
      listener();
    }
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener(LIBRARY_UPDATED_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(LIBRARY_UPDATED_EVENT, listener);
  };
}
