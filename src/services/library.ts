import type { Movie } from "../types/movie";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";

export const FAVORITES_STORAGE_KEY = "cyphim_favorites_v1";
export const CONTINUE_STORAGE_KEY = "cyphim_continue_v1";
export const LIBRARY_UPDATED_EVENT = "cyphim:library-updated";

export interface ContinueWatchingItem {
  movieSlug: string;
  movieName: string;
  posterUrl: string;
  thumbUrl?: string;
  originName?: string;
  year?: number;
  currentEpisode?: string;
  episodeCurrent?: string;
  episodeName: string;
  episodeSlug?: string;
  embedUrl?: string;
  m3u8Url?: string;
  mediaUrl?: string;
  mpegtsUrl?: string;
  currentTime: number;
  resumeTime?: number;
  duration: number;
  progressSource?: "direct" | "estimated";
  subtitleLangUsed?: string;
  qualityWatched?: string;
  deviceName?: string;
  updatedAt: number;
}

function isSameEpisode(
  item: Pick<ContinueWatchingItem, "episodeName" | "episodeSlug">,
  movieSlug: string,
  episodeName: string,
  episodeSlug?: string
): boolean {
  if (episodeSlug && item.episodeSlug) {
    return item.episodeSlug === episodeSlug;
  }

  return item.episodeName === episodeName;
}

function getResumeCheckpoint(item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime">): number {
  return Math.max(item.resumeTime ?? 0, item.currentTime);
}

function resolveMergedCurrentTime(existing: ContinueWatchingItem | undefined, incoming: ContinueWatchingItem): number {
  return Math.max(
    incoming.currentTime,
    incoming.resumeTime ?? 0,
    existing?.currentTime ?? 0,
    existing?.resumeTime ?? 0
  );
}

function resolveMergedDuration(existing: ContinueWatchingItem | undefined, incoming: ContinueWatchingItem): number {
  return Math.max(incoming.duration, existing?.duration ?? 0);
}

function isNearEnd(item: Pick<ContinueWatchingItem, "currentTime" | "duration">): boolean {
  return item.duration > 0 && item.duration - item.currentTime <= 15;
}

function shouldReplaceContinueItem(
  existing: ContinueWatchingItem | undefined,
  incoming: ContinueWatchingItem
): boolean {
  if (!existing) return true;

  const incomingResume = getResumeCheckpoint(incoming);
  const existingResume = getResumeCheckpoint(existing);
  const incomingHasMeaningfulData = incoming.updatedAt > 0 || incomingResume > 0 || incoming.duration > 0;
  if (!incomingHasMeaningfulData) return false;

  const incomingHasNewerTimestamp = incoming.updatedAt > existing.updatedAt;
  const incomingHasOlderTimestamp = incoming.updatedAt < existing.updatedAt;
  const existingHasUsefulProgress = existingResume >= 5 && !isNearEnd(existing);
  const incomingHasUsefulProgress = incomingResume >= 5 && !isNearEnd(incoming);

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
    country: movie.country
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

export function setContinueWatching(items: ContinueWatchingItem[]) {
  const normalized = [...items]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 60);
  writeJson(CONTINUE_STORAGE_KEY, normalized);
}

export function mergeContinueWatching(localItems: ContinueWatchingItem[], cloudItems: ContinueWatchingItem[]): ContinueWatchingItem[] {
  const map = new Map<string, ContinueWatchingItem>();

  const upsert = (item: ContinueWatchingItem) => {
    const key = `${item.movieSlug}__${item.episodeName}`;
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
      episodeSlug: item.episodeSlug || existing?.episodeSlug,
      embedUrl: item.embedUrl || existing?.embedUrl,
      m3u8Url: item.m3u8Url || existing?.m3u8Url,
      mediaUrl: item.mediaUrl || existing?.mediaUrl,
      mpegtsUrl: item.mpegtsUrl || existing?.mpegtsUrl,
      currentTime: resolveMergedCurrentTime(existing, item),
      resumeTime: Math.max(item.resumeTime ?? 0, item.currentTime, existing?.resumeTime ?? 0),
      duration: resolveMergedDuration(existing, item),
      progressSource: item.progressSource || existing?.progressSource,
      subtitleLangUsed: item.subtitleLangUsed || existing?.subtitleLangUsed,
      qualityWatched: item.qualityWatched || existing?.qualityWatched,
      deviceName: item.deviceName || existing?.deviceName
    });
  };

  localItems.forEach(upsert);
  cloudItems.forEach(upsert);

  return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60);
}

export function upsertContinueWatching(item: ContinueWatchingItem, options?: { forceKeep?: boolean }) {
  const existing = getContinueWatching().find(
    (entry) => entry.movieSlug === item.movieSlug && entry.episodeName === item.episodeName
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
    embedUrl: item.embedUrl || existing?.embedUrl,
    m3u8Url: item.m3u8Url || existing?.m3u8Url,
    mediaUrl: item.mediaUrl || existing?.mediaUrl,
    mpegtsUrl: item.mpegtsUrl || existing?.mpegtsUrl,
    movieName: item.movieName || existing?.movieName || item.movieSlug,
    currentTime: resolveMergedCurrentTime(existing, item),
    resumeTime: Math.max(item.resumeTime ?? 0, item.currentTime, existing?.resumeTime ?? 0),
    duration: resolveMergedDuration(existing, item),
  };

  const list = getContinueWatching().filter(
    (entry) => !(entry.movieSlug === item.movieSlug && entry.episodeName === item.episodeName)
  );

  const nearEnd = isNearEnd(normalizedItem);
  if (!options?.forceKeep && (normalizedItem.currentTime < 5 || nearEnd)) {
    writeJson(CONTINUE_STORAGE_KEY, list.slice(0, 60));
    return;
  }

  if (!shouldReplaceContinueItem(existing, normalizedItem)) {
    return;
  }

  writeJson(CONTINUE_STORAGE_KEY, [normalizedItem, ...list].slice(0, 60));
}

export function findContinueWatchingItem(
  movieSlug: string,
  episodeName: string,
  episodeSlug?: string
): ContinueWatchingItem | null {
  const items = getContinueWatching();
  return items.find((item) => item.movieSlug === movieSlug && isSameEpisode(item, movieSlug, episodeName, episodeSlug)) || null;
}

export function removeContinueWatching(movieSlug: string, episodeName: string) {
  const list = getContinueWatching().filter(
    (entry) => !(entry.movieSlug === movieSlug && entry.episodeName === episodeName)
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
