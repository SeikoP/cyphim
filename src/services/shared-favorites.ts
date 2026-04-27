import { supabase } from "../lib/supabase";
import type { SharedFavoriteMovie } from "../types/movie";

interface SharedFavoriteRpcRow {
  movie_slug: string;
  movie_name: string;
  origin_name?: string | null;
  poster_url?: string | null;
  thumb_url?: string | null;
  current_episode?: string | null;
  episode_current?: string | null;
  favorite_count: number | string;
  latest_favorited_at?: string | null;
}

function normalizeLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 12;
  return Math.max(1, Math.min(Math.floor(limit), 24));
}

export async function getSharedFavorites(limit = 12): Promise<SharedFavoriteMovie[]> {
  const normalizedLimit = normalizeLimit(limit);

  const { data, error } = await supabase.rpc("get_shared_favorites", {
    p_limit: normalizedLimit,
  });

  if (error) {
    throw error;
  }

  const rows = Array.isArray(data) ? data as SharedFavoriteRpcRow[] : [];
  return rows
    .filter((row) => row.movie_slug && row.movie_name)
    .map((row) => ({
      movieSlug: row.movie_slug,
      movieName: row.movie_name,
      originName: row.origin_name || "",
      posterUrl: row.poster_url || "",
      thumbUrl: row.thumb_url || "",
      currentEpisode: row.current_episode || "",
      episodeCurrent: row.episode_current || "",
      favoriteCount: Number(row.favorite_count || 0),
      latestFavoritedAt: row.latest_favorited_at || "",
    }));
}
