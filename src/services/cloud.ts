import { supabase } from "../lib/supabase";
import { registerOperationFailure, registerOperationRecovery } from "../runtime/recovery/operation-recovery";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getRuntimeStatus } from "../runtime/status/runtime-status";
import type { Movie } from "../types/movie";
import {
  CONTINUE_STORAGE_KEY,
  FAVORITES_STORAGE_KEY,
  findContinueWatchingItem,
  getContinueWatching,
  getFavorites,
  mergeContinueWatching,
  mergeFavorites,
  setContinueWatching,
  setFavorites,
  type ContinueWatchingItem,
} from "./library";
import {
  hasCompletedGuestImport,
  markGuestImportCompleted,
  readScopedStorageValueForUser,
} from "./account-sync";
import { syncNotificationPrefsWithCloud } from "./notification-prefs";
import { syncUserSettings } from "./user-settings";
import {
  beginWatchHistorySync,
  clearWatchHistoryEnrichment,
  completeWatchHistorySync,
} from "./watch-history-sync-status";
import { syncWatchlistsWithCloud } from "./watchlists";

let watchHistoryRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let watchHistoryRealtimeUserId = "";
let watchHistoryRealtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const WATCH_HISTORY_PENDING_OPS_KEY = "cyphim_watch_history_pending_ops_v1";
const FAVORITES_PENDING_OPS_KEY = "cyphim_favorites_pending_ops_v1";
const WATCH_HISTORY_GUEST_IMPORT_DOMAIN = "watch-history";
const FAVORITES_GUEST_IMPORT_DOMAIN = "favorites";

export type LibrarySyncMode = "local-first" | "cloud-authoritative";

interface DomainSyncOptions {
  mode?: LibrarySyncMode;
}

function resolveLibrarySyncMode(mode?: LibrarySyncMode): LibrarySyncMode {
  if (mode) return mode;
  return getRuntimeStatus()?.config.device === "android" ? "cloud-authoritative" : "local-first";
}

type WatchHistoryPendingOp =
  | {
      type: "upsert-entry";
      key: string;
      item: ContinueWatchingItem;
    }
  | {
      type: "delete-entry";
      key: string;
      movieSlug: string;
      episodeName: string;
    };

type FavoritePendingOp =
  | {
      type: "add-favorite";
      movie: Movie;
    }
  | {
      type: "remove-favorite";
      movieSlug: string;
    };

function createWatchHistoryKey(movieSlug: string, episodeName: string): string {
  return `${movieSlug}__${episodeName}`;
}

function readWatchHistoryPendingOps(): WatchHistoryPendingOp[] {
  const pending = safeLocalStorageGet<WatchHistoryPendingOp[]>(WATCH_HISTORY_PENDING_OPS_KEY, []);
  return Array.isArray(pending) ? pending : [];
}

function writeWatchHistoryPendingOps(ops: WatchHistoryPendingOp[]): void {
  safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, ops);
}

function enqueueWatchHistoryUpsert(item: ContinueWatchingItem): void {
  const snapshot = buildWatchHistorySnapshot(item);
  const key = createWatchHistoryKey(snapshot.movieSlug, snapshot.episodeName);
  const filtered = readWatchHistoryPendingOps().filter((op) => op.key !== key);
  filtered.push({
    type: "upsert-entry",
    key,
    item: snapshot,
  });
  writeWatchHistoryPendingOps(filtered);
}

function enqueueWatchHistoryDelete(movieSlug: string, episodeName: string): void {
  const key = createWatchHistoryKey(movieSlug, episodeName);
  const filtered = readWatchHistoryPendingOps().filter((op) => op.key !== key);
  filtered.push({
    type: "delete-entry",
    key,
    movieSlug,
    episodeName,
  });
  writeWatchHistoryPendingOps(filtered);
}

function readFavoritePendingOps(): FavoritePendingOp[] {
  const pending = safeLocalStorageGet<FavoritePendingOp[]>(FAVORITES_PENDING_OPS_KEY, []);
  return Array.isArray(pending) ? pending : [];
}

function writeFavoritePendingOps(ops: FavoritePendingOp[]): void {
  safeLocalStorageSet(FAVORITES_PENDING_OPS_KEY, ops);
}

function enqueueFavoriteAdd(movie: Movie): void {
  const snapshot = buildFavoriteSnapshot(movie);
  const filtered = readFavoritePendingOps().filter((op) => {
    if (op.type === "remove-favorite") return op.movieSlug !== snapshot.slug;
    return op.movie.slug !== snapshot.slug;
  });
  filtered.push({ type: "add-favorite", movie: snapshot });
  writeFavoritePendingOps(filtered);
}

function enqueueFavoriteRemove(movieSlug: string): void {
  const filtered = readFavoritePendingOps().filter((op) => {
    if (op.type === "remove-favorite") return op.movieSlug !== movieSlug;
    return op.movie.slug !== movieSlug;
  });
  filtered.push({ type: "remove-favorite", movieSlug });
  writeFavoritePendingOps(filtered);
}

function scheduleRealtimeWatchHistoryPull(delayMs = 60) {
  if (watchHistoryRealtimeDebounceTimer) {
    clearTimeout(watchHistoryRealtimeDebounceTimer);
  }

  watchHistoryRealtimeDebounceTimer = setTimeout(() => {
    syncWatchHistoryWithCloud().catch(() => {
      // Không chặn UX nếu pull realtime lỗi tạm thời.
    });
  }, delayMs);
}

export interface CloudWatchRecord {
  id?: string;
  user_id?: string;
  movie_slug: string;
  movie_name: string;
  poster_url: string;
  thumb_url?: string;
  origin_name?: string;
  year?: number;
  current_episode?: string;
  episode_current?: string;
  episode_name: string;
  episode_slug?: string;
  embed_url?: string;
  m3u8_url?: string;
  media_url?: string;
  mpegts_url?: string;
  current_time_seconds?: number;
  resume_time_seconds?: number;
  duration_seconds?: number;
  // Backward compatibility
  current_time?: number;
  duration?: number;
  progress_source?: "direct" | "estimated";
  subtitle_lang_used?: string;
  quality_watched?: string;
  device_name?: string;
  updated_at?: string;
}

export interface CloudFavoriteRecord {
  id?: string;
  user_id?: string;
  movie_slug: string;
  movie_name: string;
  origin_name?: string;
  poster_url?: string;
  thumb_url?: string;
  year?: number;
  quality?: string;
  lang?: string;
  time?: string;
  total_episodes?: number;
  current_episode?: string;
  episode_current?: string;
  updated_at?: string;
}

function pickPreferredText(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return "";
}

function pickPreferredNumber(...values: Array<number | null | undefined>): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

function buildWatchHistorySnapshot(item: ContinueWatchingItem): ContinueWatchingItem {
  const existing = findContinueWatchingItem(item.movieSlug, item.episodeName, item.episodeSlug);
  return {
    ...existing,
    ...item,
    movieName: pickPreferredText(item.movieName, existing?.movieName, item.movieSlug),
    posterUrl: pickPreferredText(item.posterUrl, existing?.posterUrl),
    thumbUrl: pickPreferredText(item.thumbUrl, existing?.thumbUrl),
    originName: pickPreferredText(item.originName, existing?.originName),
    year: pickPreferredNumber(item.year, existing?.year),
    currentEpisode: pickPreferredText(item.currentEpisode, existing?.currentEpisode),
    episodeCurrent: pickPreferredText(item.episodeCurrent, existing?.episodeCurrent),
    episodeSlug: pickPreferredText(item.episodeSlug, existing?.episodeSlug),
    embedUrl: pickPreferredText(item.embedUrl, existing?.embedUrl),
    m3u8Url: pickPreferredText(item.m3u8Url, existing?.m3u8Url),
    mediaUrl: pickPreferredText(item.mediaUrl, existing?.mediaUrl),
    mpegtsUrl: pickPreferredText(item.mpegtsUrl, existing?.mpegtsUrl),
    subtitleLangUsed: pickPreferredText(item.subtitleLangUsed, existing?.subtitleLangUsed),
    qualityWatched: pickPreferredText(item.qualityWatched, existing?.qualityWatched),
    deviceName: pickPreferredText(item.deviceName, existing?.deviceName, getRuntimeDeviceName()),
    updatedAt: item.updatedAt || existing?.updatedAt || Date.now(),
  };
}

function buildFavoriteSnapshot(movie: Movie): Movie {
  const existing = getFavorites().find((item) => item.slug === movie.slug);
  return {
    ...existing,
    ...movie,
    slug: movie.slug,
    name: pickPreferredText(movie.name, existing?.name, movie.slug),
    origin_name: pickPreferredText(movie.origin_name, movie.original_name, existing?.origin_name, existing?.original_name),
    original_name: pickPreferredText(movie.original_name, movie.origin_name, existing?.original_name, existing?.origin_name),
    poster_url: pickPreferredText(movie.poster_url, existing?.poster_url, movie.thumb_url, existing?.thumb_url),
    thumb_url: pickPreferredText(movie.thumb_url, existing?.thumb_url, movie.poster_url, existing?.poster_url),
    current_episode: pickPreferredText(movie.current_episode, existing?.current_episode),
    episode_current: pickPreferredText(movie.episode_current, existing?.episode_current),
    quality: pickPreferredText(movie.quality, existing?.quality),
    lang: pickPreferredText(movie.lang, existing?.lang),
    time: pickPreferredText(movie.time, existing?.time),
    year: pickPreferredNumber(movie.year, existing?.year),
    total_episodes: pickPreferredNumber(movie.total_episodes, existing?.total_episodes),
  };
}

function mapCloudWatchRecord(record: CloudWatchRecord): ContinueWatchingItem {
  return {
    movieSlug: record.movie_slug,
    movieName: record.movie_name,
    posterUrl: record.poster_url,
    thumbUrl: record.thumb_url || "",
    originName: record.origin_name || "",
    year: record.year,
    currentEpisode: record.current_episode || "",
    episodeCurrent: record.episode_current || "",
    episodeName: record.episode_name,
    episodeSlug: record.episode_slug || "",
    embedUrl: record.embed_url || "",
    m3u8Url: record.m3u8_url || "",
    mediaUrl: record.media_url || "",
    mpegtsUrl: record.mpegts_url || "",
    currentTime: record.current_time_seconds || record.current_time || 0,
    resumeTime: record.resume_time_seconds || record.current_time_seconds || record.current_time || 0,
    duration: record.duration_seconds || record.duration || 0,
    progressSource: record.progress_source || "estimated",
    subtitleLangUsed: record.subtitle_lang_used || "",
    qualityWatched: record.quality_watched || "",
    deviceName: record.device_name || "",
    updatedAt: record.updated_at ? new Date(record.updated_at).getTime() : 0,
  };
}

function mapCloudFavoriteRecord(record: CloudFavoriteRecord): Movie {
  return {
    slug: record.movie_slug,
    name: record.movie_name,
    origin_name: record.origin_name || "",
    poster_url: record.poster_url || "",
    thumb_url: record.thumb_url || "",
    quality: record.quality || "",
    lang: record.lang || "",
    time: record.time || "",
    total_episodes: record.total_episodes,
    current_episode: record.current_episode || "",
    episode_current: record.episode_current || "",
    year: record.year,
  };
}

async function withRetry<T>(task: () => Promise<T>, retries = 2): Promise<T> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= retries) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
      const delayMs = 300 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }

  throw lastError;
}

export { withRetry };

export interface SyncCloudLibraryOptions {
  includeUserSettings?: boolean;
  mode?: LibrarySyncMode;
}

function getRuntimeDeviceName(): string {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "Unknown";
  }

  const userAgent = navigator.userAgent || "";
  if ("__TAURI_INTERNALS__" in window) {
    if (/android/i.test(userAgent)) return "Android";
    if (/iphone|ipad|ipod/i.test(userAgent)) return "iOS";
    return "Desktop";
  }

  return "Web";
}

async function pushWatchHistoryEntry(userId: string, item: ContinueWatchingItem): Promise<void> {
  await withRetry(async () => {
    const snapshot = buildWatchHistorySnapshot(item);
    const basePayload = {
      user_id: userId,
      movie_slug: snapshot.movieSlug,
      movie_name: snapshot.movieName,
      poster_url: snapshot.posterUrl,
      thumb_url: snapshot.thumbUrl || "",
      origin_name: snapshot.originName || "",
      year: snapshot.year,
      current_episode: snapshot.currentEpisode || "",
      episode_current: snapshot.episodeCurrent || "",
      episode_name: snapshot.episodeName,
      episode_slug: snapshot.episodeSlug || "",
      embed_url: snapshot.embedUrl || "",
      m3u8_url: snapshot.m3u8Url || "",
      media_url: snapshot.mediaUrl || "",
      mpegts_url: snapshot.mpegtsUrl || "",
      current_time_seconds: snapshot.currentTime,
      resume_time_seconds: snapshot.resumeTime ?? snapshot.currentTime,
      duration_seconds: snapshot.duration,
      updated_at: new Date(snapshot.updatedAt || Date.now()).toISOString(),
    };

    const withSourcePayload = {
      ...basePayload,
      progress_source: item.progressSource || "estimated",
    };

    const withMetadataPayload = {
      ...withSourcePayload,
      subtitle_lang_used: snapshot.subtitleLangUsed || "",
      quality_watched: snapshot.qualityWatched || "",
      device_name: snapshot.deviceName || getRuntimeDeviceName(),
    };

    let { error } = await supabase.from("watch_history").upsert(withMetadataPayload, { onConflict: "user_id,movie_slug,episode_name" });

    // Tương thích ngược: nếu DB chưa có các cột metadata mới thì fallback về payload cũ.
    if (
      error &&
      [
        "subtitle_lang_used",
        "quality_watched",
        "device_name",
        "episode_slug",
        "embed_url",
        "resume_time_seconds",
        "thumb_url",
        "origin_name",
        "year",
        "current_episode",
        "episode_current",
        "media_url",
        "mpegts_url",
      ].some((column) =>
        String(error?.message || "").includes(column)
      )
    ) {
      const retryWithSource = await supabase.from("watch_history").upsert(withSourcePayload, { onConflict: "user_id,movie_slug,episode_name" });
      error = retryWithSource.error;
    }

    // Tương thích ngược: nếu DB chưa có cột progress_source thì tự động fallback.
    if (error && String(error.message || "").includes("progress_source")) {
      const retry = await supabase.from("watch_history").upsert(basePayload, { onConflict: "user_id,movie_slug,episode_name" });
      error = retry.error;
    }

    if (error) throw error;
  });
}

async function deleteWatchHistoryEntry(userId: string, movieSlug: string, episodeName: string): Promise<void> {
  const { error } = await supabase
    .from("watch_history")
    .delete()
    .eq("user_id", userId)
    .eq("movie_slug", movieSlug)
    .eq("episode_name", episodeName);

  if (error) {
    throw error;
  }
}

/** Upsert a watch-history record for the currently signed-in user */
export async function cloudUpsertWatchHistory(item: ContinueWatchingItem): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  enqueueWatchHistoryUpsert(item);
}

/** Fetch watch history from cloud and convert to local format */
export async function cloudGetWatchHistory(): Promise<ContinueWatchingItem[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("watch_history")
    .select("*")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(50);

  if (error || !data) return [];

  return data.map((r: CloudWatchRecord) => mapCloudWatchRecord(r));
}

export async function syncWatchHistoryWithCloud(options: DomainSyncOptions = {}): Promise<void> {
  try {
    const mode = resolveLibrarySyncMode(options.mode);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    let pendingOps = readWatchHistoryPendingOps();
    const enrichingKeys = pendingOps
      .filter((op): op is Extract<WatchHistoryPendingOp, { type: "upsert-entry" }> => op.type === "upsert-entry")
      .map((op) => op.key);

    beginWatchHistorySync(enrichingKeys);

    if (pendingOps.length > 0) {
      const remainingOps: WatchHistoryPendingOp[] = [];
      for (const op of pendingOps) {
        try {
          if (op.type === "upsert-entry") {
            await pushWatchHistoryEntry(user.id, op.item);
          } else {
            await deleteWatchHistoryEntry(user.id, op.movieSlug, op.episodeName);
          }
        } catch {
          remainingOps.push(op);
        }
      }

      writeWatchHistoryPendingOps(remainingOps);
      pendingOps = remainingOps;
    }

    if (pendingOps.length > 0) {
      const hasPendingDelete = pendingOps.some((op) => op.type === "delete-entry");
      if (!hasPendingDelete) {
        const cloudItems = await cloudGetWatchHistory();
        setContinueWatching(
          mode === "cloud-authoritative" ? cloudItems : mergeContinueWatching(getContinueWatching(), cloudItems)
        );
      }
      clearWatchHistoryEnrichment();
      throw new Error("Không thể đồng bộ toàn bộ lịch sử xem lên cloud.");
    }

    const cloudItems = await cloudGetWatchHistory();
    setContinueWatching(
      mode === "cloud-authoritative" ? cloudItems : mergeContinueWatching(getContinueWatching(), cloudItems)
    );
    completeWatchHistorySync();
  } catch (error) {
    clearWatchHistoryEnrichment();
    throw error;
  }
}

export async function cloudGetLatestWatchHistoryEntry(
  movieSlug: string,
  episodeName: string,
  episodeSlug?: string
): Promise<ContinueWatchingItem | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !movieSlug || !episodeName) return null;

  let query = supabase
    .from("watch_history")
    .select("*")
    .eq("user_id", user.id)
    .eq("movie_slug", movieSlug)
    .order("updated_at", { ascending: false })
    .limit(5);

  if (episodeSlug) {
    query = query.eq("episode_slug", episodeSlug);
  } else {
    query = query.eq("episode_name", episodeName);
  }

  const { data, error } = await query;
  if (error || !data?.length) return null;

  return mapCloudWatchRecord(data[0] as CloudWatchRecord);
}

export async function startWatchHistoryRealtimeSync(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id) {
    stopWatchHistoryRealtimeSync();
    return;
  }

  if (watchHistoryRealtimeChannel && watchHistoryRealtimeUserId === user.id) {
    return;
  }

  stopWatchHistoryRealtimeSync();
  watchHistoryRealtimeUserId = user.id;

  const channel = supabase
    .channel(`watch_history_realtime_${user.id}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "watch_history",
        filter: `user_id=eq.${user.id}`,
      },
      () => {
        scheduleRealtimeWatchHistoryPull();
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        scheduleRealtimeWatchHistoryPull(20);
      }
    });

  watchHistoryRealtimeChannel = channel;
}

export function stopWatchHistoryRealtimeSync(): void {
  if (watchHistoryRealtimeDebounceTimer) {
    clearTimeout(watchHistoryRealtimeDebounceTimer);
    watchHistoryRealtimeDebounceTimer = null;
  }

  if (watchHistoryRealtimeChannel) {
    supabase.removeChannel(watchHistoryRealtimeChannel).catch(() => {
      // Không chặn UX nếu remove channel lỗi.
    });
  }

  watchHistoryRealtimeChannel = null;
  watchHistoryRealtimeUserId = "";
}

/** Remove a specific watch-history entry */
export async function cloudRemoveWatchHistory(movieSlug: string, episodeName: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return;
  }

  enqueueWatchHistoryDelete(movieSlug, episodeName);
}

async function pushFavorite(userId: string, movie: Movie): Promise<void> {
  await withRetry(async () => {
    const snapshot = buildFavoriteSnapshot(movie);
    const payload = {
      user_id: userId,
      movie_slug: snapshot.slug,
      movie_name: snapshot.name,
      origin_name: snapshot.origin_name || snapshot.original_name || "",
      poster_url: snapshot.poster_url || "",
      thumb_url: snapshot.thumb_url || "",
      current_episode: snapshot.current_episode || "",
      episode_current: snapshot.episode_current || "",
      year: snapshot.year,
      quality: snapshot.quality || "",
      lang: snapshot.lang || "",
      time: snapshot.time || "",
      total_episodes: snapshot.total_episodes,
    };

    let { error } = await supabase.from("favorites").upsert(payload, { onConflict: "user_id,movie_slug" });
    if (
      error &&
      ["year", "quality", "lang", "time", "total_episodes"].some((column) =>
        String(error?.message || "").includes(column)
      )
    ) {
      const fallback = {
        user_id: userId,
        movie_slug: snapshot.slug,
        movie_name: snapshot.name,
        origin_name: snapshot.origin_name || snapshot.original_name || "",
        poster_url: snapshot.poster_url || "",
        thumb_url: snapshot.thumb_url || "",
        current_episode: snapshot.current_episode || "",
        episode_current: snapshot.episode_current || "",
      };
      const retry = await supabase.from("favorites").upsert(fallback, { onConflict: "user_id,movie_slug" });
      error = retry.error;
    }
    if (error) throw error;
  });
}

async function deleteFavorite(userId: string, movieSlug: string): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .delete()
    .eq("user_id", userId)
    .eq("movie_slug", movieSlug);

  if (error) {
    throw error;
  }
}

export async function cloudUpsertFavorite(movie: Movie): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !movie.slug) return;

  enqueueFavoriteAdd(movie);
  if (resolveLibrarySyncMode() === "cloud-authoritative") {
    await syncFavoritesWithCloud({ mode: "cloud-authoritative" });
  }
}

export async function cloudRemoveFavorite(movieSlug: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !movieSlug) {
    return;
  }

  enqueueFavoriteRemove(movieSlug);
  if (resolveLibrarySyncMode() === "cloud-authoritative") {
    await syncFavoritesWithCloud({ mode: "cloud-authoritative" });
  }
}

export async function cloudGetFavorites(): Promise<Movie[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("favorites")
    .select("*")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(80);

  if (error || !data) return [];

  return data.map((r: CloudFavoriteRecord) => mapCloudFavoriteRecord(r));
}

export async function syncFavoritesWithCloud(options: DomainSyncOptions = {}): Promise<void> {
  void options;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  let pendingOps = readFavoritePendingOps();
  if (pendingOps.length > 0) {
    const remainingOps: FavoritePendingOp[] = [];
    for (const op of pendingOps) {
      try {
        if (op.type === "add-favorite") {
          await pushFavorite(user.id, op.movie);
        } else {
          await deleteFavorite(user.id, op.movieSlug);
        }
      } catch {
        remainingOps.push(op);
      }
    }

    writeFavoritePendingOps(remainingOps);
    pendingOps = remainingOps;
  }

  if (pendingOps.length > 0) {
    throw new Error("Không thể đồng bộ toàn bộ mục yêu thích lên cloud.");
  }

  const cloudItems = await cloudGetFavorites();
  setFavorites(cloudItems);
}

export async function migrateGuestLibraryToAccount(userId: string): Promise<void> {
  if (!userId) return;

  if (!hasCompletedGuestImport(WATCH_HISTORY_GUEST_IMPORT_DOMAIN, userId)) {
    const guestItems = readScopedStorageValueForUser<ContinueWatchingItem[]>(CONTINUE_STORAGE_KEY, null, []);
    if (Array.isArray(guestItems) && guestItems.length > 0) {
      const mergedHistory = mergeContinueWatching(getContinueWatching(), guestItems);
      setContinueWatching(mergedHistory);
      mergedHistory.forEach((item) => enqueueWatchHistoryUpsert(item));
    }
    markGuestImportCompleted(WATCH_HISTORY_GUEST_IMPORT_DOMAIN, userId);
  }

  if (!hasCompletedGuestImport(FAVORITES_GUEST_IMPORT_DOMAIN, userId)) {
    const guestFavorites = readScopedStorageValueForUser<Movie[]>(FAVORITES_STORAGE_KEY, null, []);
    if (Array.isArray(guestFavorites) && guestFavorites.length > 0) {
      const mergedFavorites = mergeFavorites(getFavorites(), guestFavorites);
      setFavorites(mergedFavorites);
      mergedFavorites.forEach((movie) => {
        if (movie.slug) enqueueFavoriteAdd(movie);
      });
    }
    markGuestImportCompleted(FAVORITES_GUEST_IMPORT_DOMAIN, userId);
  }
}

// Điểm vào đồng bộ tổng, dùng cho login bootstrap và mở rộng tính năng mới sau này.
export async function syncCloudLibrary(options: SyncCloudLibraryOptions = {}): Promise<void> {
  const { includeUserSettings = true } = options;
  const mode = resolveLibrarySyncMode(options.mode);
  const { data: { user } } = await supabase.auth.getUser();

  const results = await Promise.allSettled([
    syncWatchHistoryWithCloud({ mode }),
    syncFavoritesWithCloud({ mode }),
    user && includeUserSettings ? syncUserSettings(user.id, { mode }) : Promise.resolve(),
    syncNotificationPrefsWithCloud(),
    syncWatchlistsWithCloud({ mode }),
  ]);

  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  if (rejected.length > 0) {
    registerOperationFailure("cloud-sync", rejected[0].reason);
    return;
  }

  registerOperationRecovery("cloud-sync");
}

