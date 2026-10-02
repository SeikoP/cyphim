import type { Watchlist, WatchlistItem } from "../types/movie";

export const DEFAULT_WATCHLIST_NAME = "Yêu thích";
export const DEFAULT_WATCHLIST_ICON = "❤";
export const DEFAULT_WATCHLIST_ACCENT = "rose";
const CUSTOM_WATCHLIST_ACCENTS = ["ember", "gold", "ocean", "jade", "rose", "violet"] as const;

export type LocalWatchlistState = {
  watchlists: Watchlist[];
  items: WatchlistItem[];
};

export function nowIso(): string {
  return new Date().toISOString();
}

export function timestampMs(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function isCloudNewer(cloudUpdatedAt: unknown, localUpdatedAt: unknown): boolean {
  const cloudMs = timestampMs(cloudUpdatedAt);
  const localMs = timestampMs(localUpdatedAt);
  return cloudMs > 0 && localMs > 0 && cloudMs > localMs;
}

export function mutationTimestampMs(value: {
  updated_at?: string | null;
  added_at?: string | null;
  deleted_at?: string | null;
}): number {
  return Math.max(timestampMs(value.deleted_at), timestampMs(value.updated_at), timestampMs(value.added_at));
}

export function isDeleted(value: { deleted_at?: string | null }): boolean {
  return timestampMs(value.deleted_at) > 0;
}

export function clampText(value: string): string {
  return value.trim();
}

export function createLocalWatchlistId(): string {
  return `local-watchlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function isCloudWatchlistId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export function buildCustomWatchlistAccent(index: number): string {
  return CUSTOM_WATCHLIST_ACCENTS[index % CUSTOM_WATCHLIST_ACCENTS.length];
}

export function sortWatchlists(items: Watchlist[]): Watchlist[] {
  return [...items].sort((left, right) => {
    const leftOrder = left.sort_order ?? (left.list_type === "system" ? -1000 : Number.MAX_SAFE_INTEGER);
    const rightOrder = right.sort_order ?? (right.list_type === "system" ? -1000 : Number.MAX_SAFE_INTEGER);
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return (right.updated_at || "").localeCompare(left.updated_at || "");
  });
}

export function sortWatchlistItems(items: WatchlistItem[]): WatchlistItem[] {
  return [...items].sort((left, right) => {
    if (left.watchlist_id !== right.watchlist_id) {
      return left.watchlist_id.localeCompare(right.watchlist_id);
    }
    const leftOrder = left.sort_order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.sort_order ?? Number.MAX_SAFE_INTEGER;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return (right.updated_at || right.added_at || "").localeCompare(left.updated_at || left.added_at || "");
  });
}

export function normalizeWatchlist(watchlist: Watchlist, fallbackIndex: number): Watchlist {
  const isDefaultFavorites = watchlist.name?.trim().toLowerCase() === DEFAULT_WATCHLIST_NAME.toLowerCase();
  return {
    ...watchlist,
    description: watchlist.description || "",
    is_private: Boolean(watchlist.is_private),
    icon: watchlist.icon || (isDefaultFavorites ? DEFAULT_WATCHLIST_ICON : "🎬"),
    accent: watchlist.accent || (isDefaultFavorites ? DEFAULT_WATCHLIST_ACCENT : buildCustomWatchlistAccent(fallbackIndex)),
    sort_order: watchlist.sort_order ?? (isDefaultFavorites ? -1000 : fallbackIndex + 1),
    list_type: watchlist.list_type || (isDefaultFavorites ? "system" : "custom"),
  };
}

export function normalizeWatchlistItem(item: WatchlistItem, fallbackIndex: number): WatchlistItem {
  const savedAt = item.saved_at || item.added_at || nowIso();
  return {
    ...item,
    poster_url: item.poster_url || item.thumb_url || "",
    thumb_url: item.thumb_url || item.poster_url || "",
    origin_name: item.origin_name || "",
    current_episode: item.current_episode || "",
    episode_current: item.episode_current || "",
    saved_at: savedAt,
    updated_at: item.updated_at || item.added_at || savedAt,
    sort_order: item.sort_order ?? fallbackIndex + 1,
    note: item.note || "",
  };
}

export function isUniqueViolation(error: unknown): boolean {
  const shapedError = error as { code?: string; message?: string } | null;
  const message = String(shapedError?.message || error || "");
  return shapedError?.code === "23505" || /duplicate key|unique constraint/i.test(message);
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String((error as { message?: unknown } | null)?.message || error || "");
}
