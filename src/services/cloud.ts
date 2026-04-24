import { supabase } from "../lib/supabase";
import { registerOperationFailure, registerOperationRecovery } from "../runtime/recovery/operation-recovery";
import type { Movie } from "../types/movie";
import { getContinueWatching, getFavorites, mergeContinueWatching, mergeFavorites, setContinueWatching, setFavorites, type ContinueWatchingItem } from "./library";
import { syncNotificationPrefsWithCloud } from "./notification-prefs";
import { syncUserSettings } from "./user-settings";
import { syncWatchlistsWithCloud } from "./watchlists";

let watchHistoryRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let watchHistoryRealtimeUserId = "";
let watchHistoryRealtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleRealtimeWatchHistoryPull(delayMs = 180) {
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
  episode_name: string;
  m3u8_url?: string;
  current_time_seconds?: number;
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
  current_episode?: string;
  episode_current?: string;
  updated_at?: string;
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

/** Upsert a watch-history record for the currently signed-in user */
export async function cloudUpsertWatchHistory(item: ContinueWatchingItem): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  await withRetry(async () => {
    const basePayload = {
      user_id: user.id,
      movie_slug: item.movieSlug,
      movie_name: item.movieName,
      poster_url: item.posterUrl,
      episode_name: item.episodeName,
      m3u8_url: item.m3u8Url || "",
      current_time_seconds: item.currentTime,
      duration_seconds: item.duration,
      updated_at: new Date(item.updatedAt || Date.now()).toISOString(),
    };

    const withSourcePayload = {
      ...basePayload,
      progress_source: item.progressSource || "estimated",
    };

    const withMetadataPayload = {
      ...withSourcePayload,
      subtitle_lang_used: item.subtitleLangUsed || "",
      quality_watched: item.qualityWatched || "",
      device_name: item.deviceName || "",
    };

    let { error } = await supabase.from("watch_history").upsert(withMetadataPayload, { onConflict: "user_id,movie_slug,episode_name" });

    // Tương thích ngược: nếu DB chưa có các cột metadata mới thì fallback về payload cũ.
    if (
      error &&
      ["subtitle_lang_used", "quality_watched", "device_name"].some((column) =>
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

  return data.map((r: CloudWatchRecord) => ({
    movieSlug: r.movie_slug,
    movieName: r.movie_name,
    posterUrl: r.poster_url,
    episodeName: r.episode_name,
    m3u8Url: r.m3u8_url || "",
    currentTime: r.current_time_seconds || r.current_time || 0,
    duration: r.duration_seconds || r.duration || 0,
    progressSource: r.progress_source || "estimated",
    subtitleLangUsed: r.subtitle_lang_used || "",
    qualityWatched: r.quality_watched || "",
    deviceName: r.device_name || "",
    updatedAt: r.updated_at ? new Date(r.updated_at).getTime() : 0,
  }));
}

export async function syncWatchHistoryWithCloud(): Promise<void> {
  const cloudItems = await cloudGetWatchHistory();
  const localItems = getContinueWatching();

  const merged = mergeContinueWatching(localItems, cloudItems);
  setContinueWatching(merged);

  const cloudMap = new Map(cloudItems.map((item) => [`${item.movieSlug}__${item.episodeName}`, item]));
  const pendingPush = merged.filter((item) => {
    const cloudItem = cloudMap.get(`${item.movieSlug}__${item.episodeName}`);
    return (
      !cloudItem ||
      item.updatedAt > cloudItem.updatedAt ||
      item.currentTime > cloudItem.currentTime + 5
    );
  });

  await Promise.allSettled(pendingPush.map((item) => cloudUpsertWatchHistory(item)));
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
        scheduleRealtimeWatchHistoryPull(40);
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
  if (!user) return;

  await supabase
    .from("watch_history")
    .delete()
    .eq("user_id", user.id)
    .eq("movie_slug", movieSlug)
    .eq("episode_name", episodeName);
}

export async function cloudUpsertFavorite(movie: Movie): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !movie.slug) return;

  await withRetry(async () => {
    const payload = {
      user_id: user.id,
      movie_slug: movie.slug,
      movie_name: movie.name,
      origin_name: movie.origin_name || movie.original_name || "",
      poster_url: movie.poster_url || "",
      thumb_url: movie.thumb_url || "",
      current_episode: movie.current_episode || "",
      episode_current: movie.episode_current || "",
    };

    const { error } = await supabase.from("favorites").upsert(payload, { onConflict: "user_id,movie_slug" });
    if (error) throw error;
  });
}

export async function cloudRemoveFavorite(movieSlug: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !movieSlug) return;

  await supabase
    .from("favorites")
    .delete()
    .eq("user_id", user.id)
    .eq("movie_slug", movieSlug);
}

export async function cloudGetFavorites(): Promise<Movie[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from("favorites")
    .select("movie_slug,movie_name,origin_name,poster_url,thumb_url,current_episode,episode_current,updated_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(80);

  if (error || !data) return [];

  return data.map((r: CloudFavoriteRecord) => ({
    slug: r.movie_slug,
    name: r.movie_name,
    origin_name: r.origin_name || "",
    poster_url: r.poster_url || "",
    thumb_url: r.thumb_url || "",
    current_episode: r.current_episode || "",
    episode_current: r.episode_current || "",
  }));
}

export async function syncFavoritesWithCloud(): Promise<void> {
  const [cloudItems, localItems] = await Promise.all([
    cloudGetFavorites(),
    Promise.resolve(getFavorites())
  ]);

  const merged = mergeFavorites(localItems, cloudItems);
  setFavorites(merged);

  const cloudSlugs = new Set(cloudItems.map((item) => item.slug));
  const pendingPush = merged.filter((movie) => movie.slug && !cloudSlugs.has(movie.slug));
  await Promise.allSettled(pendingPush.map((movie) => cloudUpsertFavorite(movie)));
}

// Điểm vào đồng bộ tổng, dùng cho login bootstrap và mở rộng tính năng mới sau này.
export async function syncCloudLibrary(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();

  const results = await Promise.allSettled([
    syncWatchHistoryWithCloud(),
    syncFavoritesWithCloud(),
    user ? syncUserSettings(user.id) : Promise.resolve(),
    syncNotificationPrefsWithCloud(),
    syncWatchlistsWithCloud(),
  ]);

  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  if (rejected.length > 0) {
    registerOperationFailure("cloud-sync", rejected[0].reason);
    return;
  }

  registerOperationRecovery("cloud-sync");
}

