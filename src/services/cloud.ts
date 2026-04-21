import { supabase } from "../lib/supabase";
import { getContinueWatching, mergeContinueWatching, setContinueWatching, type ContinueWatchingItem } from "./library";

export interface CloudWatchRecord {
  id?: string;
  user_id?: string;
  movie_slug: string;
  movie_name: string;
  poster_url: string;
  episode_name: string;
  m3u8_url?: string;
  current_time: number;
  duration: number;
  progress_source?: "direct" | "estimated";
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
      current_time: item.currentTime,
      duration: item.duration,
    };

    const withSourcePayload = {
      ...basePayload,
      progress_source: item.progressSource || "estimated",
    };

    let { error } = await supabase.from("watch_history").upsert(withSourcePayload, { onConflict: "user_id,movie_slug,episode_name" });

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
    currentTime: r.current_time,
    duration: r.duration,
    progressSource: r.progress_source || "estimated",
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
    return !cloudItem || item.updatedAt > cloudItem.updatedAt;
  });

  await Promise.allSettled(pendingPush.map((item) => cloudUpsertWatchHistory(item)));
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
