import { supabase } from "../lib/supabase";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import { getRuntimeStatus } from "../runtime/status/runtime-status";
import type { Movie, Watchlist, WatchlistItem } from "../types/movie";
import {
  hasCompletedGuestImport,
  markGuestImportCompleted,
  readScopedStorageValueForUser,
} from "./account-sync";
import {
  beginCloudSyncDomain,
  completeCloudSyncDomain,
  failCloudSyncDomain,
  markCloudSyncDomainPending,
} from "./cloud-sync-status";
import { resolveCloudUserId } from "./cloud-session";
import { withRetry, type LibrarySyncMode } from "./cloud";
import { getFavorites, removeFavoriteBySlug } from "./library";

const WATCHLISTS_KEY = "cyphim_watchlists_v1";
const WATCHLIST_ITEMS_KEY = "cyphim_watchlist_items_v1";
const WATCHLIST_PENDING_OPS_KEY = "cyphim_watchlists_pending_ops_v1";
const DEFAULT_WATCHLIST_NAME = "Yêu thích";
const WATCHLISTS_GUEST_IMPORT_DOMAIN = "watchlists";
const DEFAULT_WATCHLIST_ICON = "❤";
const DEFAULT_WATCHLIST_ACCENT = "rose";
const CUSTOM_WATCHLIST_ACCENTS = ["ember", "gold", "ocean", "jade", "rose", "violet"] as const;

type LocalWatchlistState = {
  watchlists: Watchlist[];
  items: WatchlistItem[];
};

interface WatchlistSyncOptions {
  mode?: LibrarySyncMode;
  userId?: string;
}

function isCloudAuthoritative(options?: WatchlistSyncOptions): boolean {
  return (options?.mode ?? getDefaultWatchlistSyncMode()) === "cloud-authoritative";
}

function getDefaultWatchlistSyncMode(): LibrarySyncMode {
  return getRuntimeStatus()?.config.device === "android" ? "cloud-authoritative" : "local-first";
}

type WatchlistUpdateInput = Partial<Pick<Watchlist, "name" | "description" | "is_private" | "icon" | "accent" | "sort_order">>;
type MoveWatchlistItemsOptions = { movieSlugs: string[]; fromWatchlistId: string; toWatchlistId: string; copy?: boolean };
type ReorderWatchlistItemsOptions = { watchlistId: string; orderedMovieSlugs: string[] };

type WatchlistPendingOp =
  | {
      type: "create-watchlist";
      localWatchlistId: string;
      name: string;
      description: string;
      is_private: boolean;
      icon: string;
      accent: string;
      sort_order: number;
      list_type: "custom";
      updated_at: string;
    }
  | {
      type: "delete-watchlist";
      watchlistId: string;
      deleted_at?: string;
    }
  | {
      type: "upsert-watchlist";
      watchlistId: string;
      name: string;
      description: string;
      is_private: boolean;
      icon: string;
      accent: string;
      sort_order: number;
      list_type: "system" | "custom";
      updated_at: string;
    }
  | {
      type: "add-movie";
      watchlistId: string;
      movie_slug: string;
      movie_name: string;
      poster_url: string;
      thumb_url: string;
      origin_name: string;
      current_episode: string;
      episode_current: string;
      year?: number;
      saved_at: string;
      updated_at: string;
      sort_order: number;
      note?: string;
    }
  | {
      type: "remove-movie";
      watchlistId: string;
      movie_slug: string;
      remove_from_favorites?: boolean;
      removed_at?: string;
    };

function nowIso(): string {
  return new Date().toISOString();
}

function timestampMs(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function isCloudNewer(cloudUpdatedAt: unknown, localUpdatedAt: unknown): boolean {
  const cloudMs = timestampMs(cloudUpdatedAt);
  const localMs = timestampMs(localUpdatedAt);
  return cloudMs > 0 && localMs > 0 && cloudMs > localMs;
}

function mutationTimestampMs(value: { updated_at?: string | null; added_at?: string | null; deleted_at?: string | null }): number {
  return Math.max(timestampMs(value.deleted_at), timestampMs(value.updated_at), timestampMs(value.added_at));
}

function isDeleted(value: { deleted_at?: string | null }): boolean {
  return timestampMs(value.deleted_at) > 0;
}

function clampText(value: string): string {
  return value.trim();
}

function createLocalWatchlistId(): string {
  return `local-watchlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function isCloudWatchlistId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

function buildCustomWatchlistAccent(index: number): string {
  return CUSTOM_WATCHLIST_ACCENTS[index % CUSTOM_WATCHLIST_ACCENTS.length];
}

function sortWatchlists(items: Watchlist[]): Watchlist[] {
  return [...items].sort((left, right) => {
    const leftOrder = left.sort_order ?? (left.list_type === "system" ? -1000 : Number.MAX_SAFE_INTEGER);
    const rightOrder = right.sort_order ?? (right.list_type === "system" ? -1000 : Number.MAX_SAFE_INTEGER);
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return (right.updated_at || "").localeCompare(left.updated_at || "");
  });
}

function sortWatchlistItems(items: WatchlistItem[]): WatchlistItem[] {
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

function normalizeWatchlist(watchlist: Watchlist, fallbackIndex: number): Watchlist {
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

function normalizeWatchlistItem(item: WatchlistItem, fallbackIndex: number): WatchlistItem {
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

function isUniqueViolation(error: unknown): boolean {
  const shapedError = error as { code?: string; message?: string } | null;
  const message = String(shapedError?.message || error || "");
  return shapedError?.code === "23505" || /duplicate key|unique constraint/i.test(message);
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String((error as { message?: unknown } | null)?.message || error || "");
}

function readLocalState(): LocalWatchlistState {
  const watchlists = safeLocalStorageGet<Watchlist[]>(getScopedStorageKey(WATCHLISTS_KEY), []);
  const items = safeLocalStorageGet<WatchlistItem[]>(getScopedStorageKey(WATCHLIST_ITEMS_KEY), []);
  return {
    watchlists: sortWatchlists((Array.isArray(watchlists) ? watchlists : []).map(normalizeWatchlist)),
    items: sortWatchlistItems((Array.isArray(items) ? items : []).map(normalizeWatchlistItem)),
  };
}

function writeLocalState(state: LocalWatchlistState): void {
  safeLocalStorageSet(getScopedStorageKey(WATCHLISTS_KEY), sortWatchlists(state.watchlists.map(normalizeWatchlist)));
  safeLocalStorageSet(getScopedStorageKey(WATCHLIST_ITEMS_KEY), sortWatchlistItems(state.items.map(normalizeWatchlistItem)));
}

function filterActiveCloudState(state: LocalWatchlistState): LocalWatchlistState {
  const activeWatchlistIds = new Set(state.watchlists.filter((watchlist) => !isDeleted(watchlist)).map((watchlist) => watchlist.id));
  return {
    watchlists: state.watchlists.filter((watchlist) => !isDeleted(watchlist)),
    items: state.items.filter((item) => !isDeleted(item) && activeWatchlistIds.has(item.watchlist_id)),
  };
}

function readPendingOps(): WatchlistPendingOp[] {
  const pending = safeLocalStorageGet<WatchlistPendingOp[]>(getScopedStorageKey(WATCHLIST_PENDING_OPS_KEY), []);
  return Array.isArray(pending) ? pending : [];
}

function writePendingOps(ops: WatchlistPendingOp[]): void {
  safeLocalStorageSet(getScopedStorageKey(WATCHLIST_PENDING_OPS_KEY), ops);
  markCloudSyncDomainPending("watchlists", {
    pendingCount: ops.length,
    cloudEnabled: getRuntimeStatus()?.config.cloudEnabled ?? true,
    retryable: true,
  });
}

export function getPendingWatchlistsSyncCount(): number {
  return readPendingOps().length;
}

function getDefaultWatchlistRecord(id = `local-favorites-${Date.now()}`): Watchlist {
  const timestamp = nowIso();
  return normalizeWatchlist({
    id,
    name: DEFAULT_WATCHLIST_NAME,
    description: "Danh sách yêu thích mặc định",
    is_private: false,
    icon: DEFAULT_WATCHLIST_ICON,
    accent: DEFAULT_WATCHLIST_ACCENT,
    sort_order: -1000,
    list_type: "system",
    created_at: timestamp,
    updated_at: timestamp,
  }, 0);
}

function getNextWatchlistSortOrder(watchlists: Watchlist[]): number {
  return Math.max(
    0,
    ...watchlists
      .filter((watchlist) => watchlist.list_type !== "system")
      .map((watchlist) => watchlist.sort_order ?? 0)
  ) + 1;
}

function getNextItemSortOrder(items: WatchlistItem[], watchlistId: string): number {
  return Math.max(
    0,
    ...items.filter((item) => item.watchlist_id === watchlistId).map((item) => item.sort_order ?? 0)
  ) + 1;
}

function buildDefaultFavoriteItems(watchlistId: string, existingItems: WatchlistItem[]): WatchlistItem[] {
  const activeDefaultSlugs = new Set(
    existingItems
      .filter((item) => item.watchlist_id === watchlistId && !isDeleted(item))
      .map((item) => item.movie_slug)
  );
  const firstSortOrder = getNextItemSortOrder(existingItems, watchlistId);
  return getFavorites()
    .filter((movie) => movie.slug && !activeDefaultSlugs.has(movie.slug))
    .map((movie, index) =>
      createLocalWatchlistItem(watchlistId, movie, {
        sort_order: firstSortOrder + index,
      })
    );
}

function ensureDefaultWatchlist(state: LocalWatchlistState): LocalWatchlistState {
  const existing = state.watchlists.find((w) => w.name.toLowerCase() === DEFAULT_WATCHLIST_NAME.toLowerCase());
  if (existing) {
    const normalizedState = {
      watchlists: sortWatchlists(state.watchlists.map((watchlist, index) => normalizeWatchlist(watchlist, index))),
      items: sortWatchlistItems(state.items.map((item, index) => normalizeWatchlistItem(item, index))),
    };
    const defaultWatchlist = normalizedState.watchlists.find((w) => w.name.toLowerCase() === DEFAULT_WATCHLIST_NAME.toLowerCase());
    const missingFavoriteItems = defaultWatchlist
      ? buildDefaultFavoriteItems(defaultWatchlist.id, normalizedState.items)
      : [];
    if (missingFavoriteItems.length === 0) {
      return normalizedState;
    }
    const nextState = {
      watchlists: normalizedState.watchlists,
      items: sortWatchlistItems([
        ...normalizedState.items.filter(
          (item) =>
            item.watchlist_id !== defaultWatchlist?.id ||
            !missingFavoriteItems.some((favoriteItem) => favoriteItem.movie_slug === item.movie_slug && isDeleted(item))
        ),
        ...missingFavoriteItems,
      ]),
    };
    writeLocalState(nextState);
    return nextState;
  }

  const defaultWatchlist = getDefaultWatchlistRecord();
  const favoriteItems = buildDefaultFavoriteItems(defaultWatchlist.id, []);

  const nextState = {
    watchlists: sortWatchlists([defaultWatchlist, ...state.watchlists]),
    items: sortWatchlistItems([...favoriteItems, ...state.items]),
  };
  writeLocalState(nextState);
  return nextState;
}

function createLocalWatchlistRecord(
  name: string,
  description = "",
  id = createLocalWatchlistId(),
  options?: Partial<Pick<Watchlist, "is_private" | "icon" | "accent" | "sort_order" | "list_type">>
): Watchlist {
  const timestamp = nowIso();
  return normalizeWatchlist({
    id,
    name,
    description,
    is_private: options?.is_private ?? false,
    icon: options?.icon || "🎬",
    accent: options?.accent || "ember",
    sort_order: options?.sort_order ?? 0,
    list_type: options?.list_type || "custom",
    created_at: timestamp,
    updated_at: timestamp,
  }, 0);
}

function createLocalWatchlistItem(
  watchlistId: string,
  movie: Movie,
  overrides?: Partial<Pick<WatchlistItem, "sort_order" | "note">>
): WatchlistItem {
  const timestamp = nowIso();
  return normalizeWatchlistItem({
    id: `local-item-${watchlistId}-${movie.slug}`,
    watchlist_id: watchlistId,
    movie_slug: movie.slug,
    movie_name: movie.name,
    poster_url: movie.poster_url || movie.thumb_url || "",
    thumb_url: movie.thumb_url || movie.poster_url || "",
    origin_name: movie.origin_name || movie.original_name || "",
    current_episode: movie.current_episode || "",
    episode_current: movie.episode_current || "",
    year: movie.year,
    added_at: timestamp,
    saved_at: timestamp,
    updated_at: timestamp,
    sort_order: overrides?.sort_order ?? 0,
    note: overrides?.note || "",
  }, 0);
}

function buildWatchlistSnapshot(watchlist: Watchlist) {
  return {
    watchlistId: watchlist.id,
    name: watchlist.name,
    description: watchlist.description || "",
    is_private: Boolean(watchlist.is_private),
    icon: watchlist.icon || "🎬",
    accent: watchlist.accent || "ember",
    sort_order: watchlist.sort_order ?? 0,
    list_type: watchlist.list_type || "custom",
  } as const;
}

function buildWatchlistItemSnapshot(item: WatchlistItem) {
  return {
    movie_slug: item.movie_slug,
    movie_name: item.movie_name,
    poster_url: item.poster_url || "",
    thumb_url: item.thumb_url || "",
    origin_name: item.origin_name || "",
    current_episode: item.current_episode || "",
    episode_current: item.episode_current || "",
    year: item.year,
    saved_at: item.saved_at || item.added_at || nowIso(),
    updated_at: item.updated_at || item.added_at || nowIso(),
    sort_order: item.sort_order ?? 0,
    note: item.note || "",
  } as const;
}

function updateLocalWatchlistState(
  recipe: (state: LocalWatchlistState) => LocalWatchlistState
): LocalWatchlistState {
  const nextState = ensureDefaultWatchlist(recipe(getLocalWatchlistsState()));
  writeLocalState(nextState);
  return nextState;
}

function remapWatchlistIdInState(state: LocalWatchlistState, oldId: string, nextId: string): LocalWatchlistState {
  if (!oldId || !nextId || oldId === nextId) return state;
  return {
    watchlists: sortWatchlists(state.watchlists.map((watchlist) => (watchlist.id === oldId ? { ...watchlist, id: nextId } : watchlist))),
    items: sortWatchlistItems(
      state.items.map((item) =>
        item.watchlist_id === oldId
          ? {
              ...item,
              id: item.id.startsWith(`local-item-${oldId}-`) ? `local-item-${nextId}-${item.movie_slug}` : item.id,
              watchlist_id: nextId,
            }
          : item
      )
    ),
  };
}

function remapWatchlistIdInOps(ops: WatchlistPendingOp[], oldId: string, nextId: string): WatchlistPendingOp[] {
  if (!oldId || !nextId || oldId === nextId) return ops;
  return ops.map((op) => {
    if (op.type === "create-watchlist") {
      return op.localWatchlistId === oldId ? { ...op, localWatchlistId: nextId } : op;
    }
    if ("watchlistId" in op && op.watchlistId === oldId) {
      return { ...op, watchlistId: nextId };
    }
    return op;
  });
}

function enqueueCreateWatchlist(ops: WatchlistPendingOp[], watchlist: Watchlist): WatchlistPendingOp[] {
  const snapshot = buildWatchlistSnapshot(watchlist);
  return [
    ...ops.filter((op) => !(op.type === "upsert-watchlist" && op.watchlistId === watchlist.id)),
    {
      type: "create-watchlist",
      localWatchlistId: snapshot.watchlistId,
      name: snapshot.name,
      description: snapshot.description,
      is_private: snapshot.is_private,
      icon: snapshot.icon,
      accent: snapshot.accent,
      sort_order: snapshot.sort_order,
      list_type: "custom",
      updated_at: watchlist.updated_at || nowIso(),
    },
  ];
}

function enqueueUpsertWatchlist(ops: WatchlistPendingOp[], watchlist: Watchlist): WatchlistPendingOp[] {
  if (watchlist.list_type === "system") return ops;
  const snapshot = buildWatchlistSnapshot(watchlist);
  const filtered = ops.filter(
    (op) =>
      !(
        op.type === "upsert-watchlist" &&
        op.watchlistId === watchlist.id
      )
  );
  return [
    ...filtered,
    {
      type: "upsert-watchlist",
      watchlistId: snapshot.watchlistId,
      name: snapshot.name,
      description: snapshot.description,
      is_private: snapshot.is_private,
      icon: snapshot.icon,
      accent: snapshot.accent,
      sort_order: snapshot.sort_order,
      list_type: snapshot.list_type,
      updated_at: watchlist.updated_at || nowIso(),
    },
  ];
}

function enqueueDeleteWatchlist(ops: WatchlistPendingOp[], watchlistId: string): WatchlistPendingOp[] {
  const hasPendingCreate = ops.some((op) => op.type === "create-watchlist" && op.localWatchlistId === watchlistId);
  const filtered = ops.filter((op) => {
    if (op.type === "create-watchlist") {
      return op.localWatchlistId !== watchlistId;
    }
    if ("watchlistId" in op) {
      return op.watchlistId !== watchlistId;
    }
    return true;
  });

  if (hasPendingCreate) {
    return filtered;
  }

  return [...filtered, { type: "delete-watchlist", watchlistId, deleted_at: nowIso() }];
}

function enqueueAddMovie(ops: WatchlistPendingOp[], watchlistId: string, itemSnapshot: ReturnType<typeof buildWatchlistItemSnapshot>): WatchlistPendingOp[] {
  const filtered = ops.filter(
    (op) =>
      !(
        op.type === "remove-movie" &&
        op.watchlistId === watchlistId &&
        op.movie_slug === itemSnapshot.movie_slug
      ) &&
      !(
        op.type === "add-movie" &&
        op.watchlistId === watchlistId &&
        op.movie_slug === itemSnapshot.movie_slug
      )
  );

  return [
    ...filtered,
    {
      type: "add-movie",
      watchlistId,
      ...itemSnapshot,
    },
  ];
}

function enqueueRemoveMovie(
  ops: WatchlistPendingOp[],
  watchlistId: string,
  movieSlug: string,
  removeFromFavorites = false
): WatchlistPendingOp[] {
  const hadPendingAdd = ops.some((op) => op.type === "add-movie" && op.watchlistId === watchlistId && op.movie_slug === movieSlug);
  const filtered = ops.filter(
    (op) => !(
      op.type === "add-movie" &&
      op.watchlistId === watchlistId &&
      op.movie_slug === movieSlug
    )
  );

  if (hadPendingAdd) {
    return filtered;
  }

  const existingRemove = filtered.find(
    (op): op is Extract<WatchlistPendingOp, { type: "remove-movie" }> =>
      op.type === "remove-movie" && op.watchlistId === watchlistId && op.movie_slug === movieSlug
  );
  if (existingRemove) {
    return filtered.map((op) =>
      op === existingRemove ? { ...op, remove_from_favorites: op.remove_from_favorites || removeFromFavorites } : op
    );
  }

  return [
    ...filtered,
    {
      type: "remove-movie",
      watchlistId,
      movie_slug: movieSlug,
      remove_from_favorites: removeFromFavorites,
      removed_at: nowIso(),
    },
  ];
}

function mergeCloudStateWithLocal(cloudState: LocalWatchlistState, localState: LocalWatchlistState): LocalWatchlistState {
  const localWatchlistExtras = new Map(localState.watchlists.map((watchlist) => [watchlist.id, watchlist]));
  const localWatchlistByName = new Map(localState.watchlists.map((watchlist) => [watchlist.name.trim().toLowerCase(), watchlist]));
  const localItemExtras = new Map(localState.items.map((item) => [`${item.watchlist_id}__${item.movie_slug}`, item]));

  return {
    watchlists: sortWatchlists(
      cloudState.watchlists.map((watchlist, index) => {
        const localMatch =
          localWatchlistExtras.get(watchlist.id) ||
          localWatchlistByName.get(watchlist.name.trim().toLowerCase());
        const useLocal = Boolean(localMatch && timestampMs(localMatch.updated_at) > timestampMs(watchlist.updated_at));
        const mergedWatchlist: Watchlist = useLocal && localMatch
          ? {
              ...watchlist,
              ...localMatch,
              icon: localMatch.icon || watchlist.icon,
              accent: localMatch.accent || watchlist.accent,
              sort_order: localMatch.sort_order ?? watchlist.sort_order,
              list_type: localMatch.list_type || watchlist.list_type,
            }
          : {
              ...localMatch,
              ...watchlist,
              icon: watchlist.icon || localMatch?.icon,
              accent: watchlist.accent || localMatch?.accent,
              sort_order: watchlist.sort_order ?? localMatch?.sort_order,
              list_type: watchlist.list_type || localMatch?.list_type,
            };
        return normalizeWatchlist(mergedWatchlist, index);
      })
    ),
    items: sortWatchlistItems(
      cloudState.items.map((item, index) => {
        const localMatch = localItemExtras.get(`${item.watchlist_id}__${item.movie_slug}`);
        const useLocal = Boolean(localMatch && timestampMs(localMatch.updated_at || localMatch.added_at) > timestampMs(item.updated_at || item.added_at));
        const mergedItem: WatchlistItem = useLocal && localMatch
          ? {
              ...item,
              ...localMatch,
              saved_at: localMatch.saved_at || item.saved_at || item.added_at,
              updated_at: localMatch.updated_at || item.updated_at || item.added_at,
              sort_order: localMatch.sort_order ?? item.sort_order,
              note: localMatch.note || item.note || "",
            }
          : {
              ...localMatch,
              ...item,
              saved_at: item.saved_at || localMatch?.saved_at || item.added_at,
              updated_at: item.updated_at || localMatch?.updated_at || item.added_at,
              sort_order: item.sort_order ?? localMatch?.sort_order,
              note: item.note || localMatch?.note || "",
            };
        return normalizeWatchlistItem(mergedItem, index);
      })
    ),
  };
}

async function fetchCloudState(userId: string): Promise<LocalWatchlistState> {
  const listsResult: { data: Watchlist[] | null; error: unknown } = await supabase
    .from("watchlists")
    .select("id,user_id,name,description,is_private,icon,accent,sort_order,list_type,created_at,updated_at,deleted_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  const itemsResult: { data: WatchlistItem[] | null; error: unknown } = await supabase
    .from("watchlist_items")
    .select("id,watchlist_id,movie_slug,movie_name,poster_url,thumb_url,origin_name,current_episode,episode_current,year,added_at,saved_at,updated_at,deleted_at,sort_order,note")
    .eq("user_id", userId)
    .order("added_at", { ascending: false });

  if (listsResult.error || itemsResult.error) {
    throw listsResult.error || itemsResult.error;
  }

  return {
    watchlists: (listsResult.data || []) as Watchlist[],
    items: (itemsResult.data || []) as WatchlistItem[],
  };
}

async function insertCloudWatchlist(userId: string, watchlist: Watchlist): Promise<Watchlist> {
  const fullPayload = {
    user_id: userId,
    name: clampText(watchlist.name),
    description: clampText(watchlist.description || ""),
    is_private: Boolean(watchlist.is_private),
    icon: watchlist.icon || "🎬",
    accent: watchlist.accent || "ember",
    sort_order: watchlist.sort_order ?? 0,
    list_type: watchlist.list_type || "custom",
  };

  const initialInsert = await supabase
    .from("watchlists")
    .insert(fullPayload)
    .select("id,user_id,name,description,is_private,icon,accent,sort_order,list_type,created_at,updated_at")
    .single();
  const data = initialInsert.data as Partial<Watchlist> | null;
  const error = initialInsert.error;

  if (error || !data) {
    throw error || new Error("Không tạo được watchlist trên cloud.");
  }

  return normalizeWatchlist({ ...(data as Watchlist), ...fullPayload }, 0);
}

async function upsertCloudWatchlist(userId: string, watchlist: Watchlist): Promise<void> {
  await withRetry(async () => {
    const fullPayload = {
      id: watchlist.id,
      user_id: userId,
      name: clampText(watchlist.name),
      description: clampText(watchlist.description || ""),
      is_private: Boolean(watchlist.is_private),
      icon: watchlist.icon || "🎬",
      accent: watchlist.accent || "ember",
      sort_order: watchlist.sort_order ?? 0,
      list_type: watchlist.list_type || "custom",
      deleted_at: null,
      updated_at: watchlist.updated_at || nowIso(),
    };

    const { error } = await supabase.from("watchlists").upsert(fullPayload, { onConflict: "id" });
    if (error) throw error;
  }, 2);
}

async function createOrFindCloudWatchlist(userId: string, watchlist: Watchlist): Promise<Watchlist> {
  try {
    return await insertCloudWatchlist(userId, watchlist);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const cloudState = await fetchCloudState(userId);
    const existing = cloudState.watchlists.find((entry) => entry.name.trim().toLowerCase() === watchlist.name.trim().toLowerCase());
    if (existing) return normalizeWatchlist(existing, 0);
    throw error;
  }
}

async function ensureCloudWatchlistId(
  userId: string,
  state: LocalWatchlistState,
  ops: WatchlistPendingOp[],
  watchlistId: string
): Promise<{ state: LocalWatchlistState; ops: WatchlistPendingOp[]; watchlistId: string }> {
  if (isCloudWatchlistId(watchlistId)) {
    return { state, ops, watchlistId };
  }

  const pendingCreate = ops.find(
    (op): op is Extract<WatchlistPendingOp, { type: "create-watchlist" }> =>
      op.type === "create-watchlist" && op.localWatchlistId === watchlistId
  );
  const pendingUpsert = ops.find(
    (op): op is Extract<WatchlistPendingOp, { type: "upsert-watchlist" }> =>
      op.type === "upsert-watchlist" && op.watchlistId === watchlistId
  );
  const localWatchlist = state.watchlists.find((entry) => entry.id === watchlistId);
  const source = localWatchlist || (pendingCreate
    ? createLocalWatchlistRecord(pendingCreate.name, pendingCreate.description, pendingCreate.localWatchlistId, pendingCreate)
    : null) || (pendingUpsert
    ? createLocalWatchlistRecord(pendingUpsert.name, pendingUpsert.description, pendingUpsert.watchlistId, pendingUpsert)
    : null);

  if (!source) {
    throw new Error(`Không tìm thấy watchlist local để map lên cloud: ${watchlistId}`);
  }

  const cloudWatchlist = await createOrFindCloudWatchlist(userId, source);
  const remappedState = remapWatchlistIdInState(state, watchlistId, cloudWatchlist.id);
  const remappedOps = remapWatchlistIdInOps(ops, watchlistId, cloudWatchlist.id);
  writeLocalState(remappedState);
  return { state: remappedState, ops: remappedOps, watchlistId: cloudWatchlist.id };
}

async function deleteCloudWatchlist(userId: string, watchlistId: string, deletedAt = nowIso()): Promise<void> {
  const table = supabase.from("watchlists") as unknown as {
    update?: (payload: Record<string, unknown>) => { eq: (field: string, value: string) => { eq: (field: string, value: string) => Promise<{ error: unknown }> } };
    delete: () => { eq: (field: string, value: string) => { eq: (field: string, value: string) => Promise<{ error: unknown }> } };
  };
  const { error } = typeof table.update === "function"
    ? await table.update({ deleted_at: deletedAt, updated_at: deletedAt }).eq("user_id", userId).eq("id", watchlistId)
    : await table.delete().eq("user_id", userId).eq("id", watchlistId);
  if (error) {
    throw error;
  }
}

async function upsertCloudWatchlistItem(userId: string, watchlistId: string, item: ReturnType<typeof buildWatchlistItemSnapshot>): Promise<void> {
  await withRetry(async () => {
    const fullPayload = {
      user_id: userId,
      watchlist_id: watchlistId,
      movie_slug: item.movie_slug,
      movie_name: item.movie_name,
      poster_url: item.poster_url || "",
      thumb_url: item.thumb_url || "",
      origin_name: item.origin_name || "",
      current_episode: item.current_episode || "",
      episode_current: item.episode_current || "",
      year: item.year,
      saved_at: item.saved_at,
      updated_at: item.updated_at,
      deleted_at: null,
      sort_order: item.sort_order,
      note: item.note || "",
    };

    const { error } = await supabase.from("watchlist_items").upsert(fullPayload, { onConflict: "watchlist_id,movie_slug" });
    if (error) throw error;
  }, 2);
}

async function deleteCloudWatchlistItem(userId: string, watchlistId: string, movieSlug: string, removedAt = nowIso()): Promise<void> {
  const { error } = await supabase
    .from("watchlist_items")
    .upsert({
      user_id: userId,
      watchlist_id: watchlistId,
      movie_slug: movieSlug,
      movie_name: movieSlug,
      poster_url: "",
      thumb_url: "",
      origin_name: "",
      current_episode: "",
      episode_current: "",
      saved_at: removedAt,
      updated_at: removedAt,
      deleted_at: removedAt,
      sort_order: 0,
      note: "",
    }, { onConflict: "watchlist_id,movie_slug" });

  if (error) {
    throw error;
  }
}

async function deleteCloudFavorite(userId: string, movieSlug: string, removedAt = nowIso()): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .upsert({
      user_id: userId,
      movie_slug: movieSlug,
      movie_name: movieSlug,
      origin_name: "",
      poster_url: "",
      thumb_url: "",
      current_episode: "",
      episode_current: "",
      deleted_at: removedAt,
      updated_at: removedAt,
    }, { onConflict: "user_id,movie_slug" });

  if (error) {
    throw error;
  }
}

export function getLocalWatchlistsState(): LocalWatchlistState {
  const state = readLocalState();
  return ensureDefaultWatchlist(state);
}

export function getWatchlistItems(watchlistId: string): WatchlistItem[] {
  const state = getLocalWatchlistsState();
  return sortWatchlistItems(state.items.filter((item) => item.watchlist_id === watchlistId));
}

export async function cloudGetWatchlists(options: WatchlistSyncOptions = {}): Promise<LocalWatchlistState> {
  const userId = await resolveCloudUserId(options);
  if (!userId) return getLocalWatchlistsState();

  const pendingOps = readPendingOps();
  if (pendingOps.length > 0) {
    return getLocalWatchlistsState();
  }

  try {
    const cloudState = await fetchCloudState(userId);
    const activeCloudState = filterActiveCloudState(cloudState);
    const merged = ensureDefaultWatchlist(
      isCloudAuthoritative(options) ? activeCloudState : mergeCloudStateWithLocal(activeCloudState, getLocalWatchlistsState())
    );
    writeLocalState(merged);
    return merged;
  } catch {
    return getLocalWatchlistsState();
  }
}

export async function cloudCreateWatchlist(
  name: string,
  description = "",
  options?: Partial<Pick<Watchlist, "icon" | "accent" | "is_private" | "sort_order">>
): Promise<Watchlist | null> {
  const trimmedName = name.trim();
  if (!trimmedName) return null;

  const currentState = getLocalWatchlistsState();
  const watchlist = createLocalWatchlistRecord(trimmedName, description.trim(), createLocalWatchlistId(), {
    icon: options?.icon || "🎬",
    accent: options?.accent || buildCustomWatchlistAccent(currentState.watchlists.length),
    is_private: options?.is_private ?? false,
    sort_order: options?.sort_order ?? getNextWatchlistSortOrder(currentState.watchlists),
    list_type: "custom",
  });

  updateLocalWatchlistState((state) => ({
    ...state,
    watchlists: sortWatchlists([watchlist, ...state.watchlists]),
  }));

  writePendingOps(enqueueCreateWatchlist(readPendingOps(), watchlist));
  const userId = await resolveCloudUserId();
  if (!userId) {
    return watchlist;
  }
  try {
    await syncWatchlistsWithCloud({ userId });
    return getLocalWatchlistsState().watchlists.find((item) => item.name === watchlist.name && item.description === watchlist.description) || watchlist;
  } catch {
    return watchlist;
  }
}

export async function cloudDeleteWatchlist(watchlistId: string): Promise<void> {
  if (!watchlistId) return;

  const state = getLocalWatchlistsState();
  const targetWatchlist = state.watchlists.find((watchlist) => watchlist.id === watchlistId);
  if (!targetWatchlist || targetWatchlist.list_type === "system") return;

  updateLocalWatchlistState((current) => ({
    watchlists: current.watchlists.filter((watchlist) => watchlist.id !== watchlistId),
    items: current.items.filter((item) => item.watchlist_id !== watchlistId),
  }));

  writePendingOps(enqueueDeleteWatchlist(readPendingOps(), watchlistId));
  const userId = await resolveCloudUserId();
  if (!userId) {
    return;
  }
  try {
    await syncWatchlistsWithCloud({ userId });
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

export async function updateWatchlist(watchlistId: string, updates: WatchlistUpdateInput): Promise<void> {
  if (!watchlistId) return;
  let nextWatchlist: Watchlist | undefined;

  updateLocalWatchlistState((state) => {
    const watchlists = state.watchlists.map((watchlist) => {
      if (watchlist.id !== watchlistId) return watchlist;
      if (watchlist.list_type === "system") {
        nextWatchlist = watchlist;
        return watchlist;
      }
      nextWatchlist = normalizeWatchlist({
        ...watchlist,
        ...updates,
        updated_at: nowIso(),
      }, 0);
      return nextWatchlist;
    });
    return {
      watchlists: sortWatchlists(watchlists),
      items: state.items,
    };
  });

  if (!nextWatchlist || nextWatchlist.list_type === "system") return;

  writePendingOps(enqueueUpsertWatchlist(readPendingOps(), nextWatchlist));
  const userId = await resolveCloudUserId();
  if (!userId) return;
  try {
    await syncWatchlistsWithCloud({ userId });
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

export async function reorderWatchlists(orderedWatchlistIds: string[]): Promise<void> {
  if (orderedWatchlistIds.length === 0) return;
  const orderMap = new Map(orderedWatchlistIds.map((id, index) => [id, index + 1]));
  let updatedWatchlists: Watchlist[] = [];

  updateLocalWatchlistState((state) => {
    updatedWatchlists = state.watchlists.map((watchlist) => {
      if (watchlist.list_type === "system") return watchlist;
      const nextOrder = orderMap.get(watchlist.id) ?? watchlist.sort_order ?? 0;
      return normalizeWatchlist({
        ...watchlist,
        sort_order: nextOrder,
        updated_at: nowIso(),
      }, 0);
    });
    return {
      watchlists: sortWatchlists(updatedWatchlists),
      items: state.items,
    };
  });

  let ops = readPendingOps();
  updatedWatchlists.filter((watchlist) => watchlist.list_type !== "system").forEach((watchlist) => {
    ops = enqueueUpsertWatchlist(ops, watchlist);
  });
  writePendingOps(ops);
  const userId = await resolveCloudUserId();
  if (!userId) return;
  try {
    await syncWatchlistsWithCloud({ userId });
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

async function flushPendingWatchlistSync(): Promise<void> {
  const userId = await resolveCloudUserId();
  if (!userId) return;
  try {
    await syncWatchlistsWithCloud({ userId });
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

export async function addMovieToWatchlist(watchlistId: string, movie: Movie, options?: { note?: string; deferSync?: boolean }): Promise<void> {
  if (!watchlistId || !movie.slug) return;

  const state = getLocalWatchlistsState();
  const alreadyExists = state.items.some((item) => item.watchlist_id === watchlistId && item.movie_slug === movie.slug);
  if (alreadyExists) return;

  const createdItem = createLocalWatchlistItem(watchlistId, movie, {
    sort_order: getNextItemSortOrder(state.items, watchlistId),
    note: options?.note || "",
  });

  updateLocalWatchlistState((current) => ({
    watchlists: current.watchlists.map((watchlist) =>
      watchlist.id === watchlistId ? { ...watchlist, updated_at: nowIso() } : watchlist
    ),
    items: sortWatchlistItems([createdItem, ...current.items]),
  }));

  let ops = readPendingOps();
  const watchlist = getLocalWatchlistsState().watchlists.find((entry) => entry.id === watchlistId);
  if (watchlist && watchlist.list_type !== "system") {
    ops = enqueueUpsertWatchlist(ops, watchlist);
  }
  writePendingOps(enqueueAddMovie(ops, watchlistId, buildWatchlistItemSnapshot(createdItem)));
  if (!options?.deferSync) {
    await flushPendingWatchlistSync();
  }
}

export async function removeMovieFromWatchlist(
  watchlistId: string,
  movieSlug: string,
  options?: { deferSync?: boolean },
): Promise<void> {
  if (!watchlistId || !movieSlug) return;

  const state = getLocalWatchlistsState();
  const targetWatchlist = state.watchlists.find((watchlist) => watchlist.id === watchlistId);
  const isFavoritesWatchlist = targetWatchlist?.name?.trim().toLowerCase() === DEFAULT_WATCHLIST_NAME.toLowerCase();

  if (isFavoritesWatchlist) {
    removeFavoriteBySlug(movieSlug);
  }

  updateLocalWatchlistState((current) => ({
    watchlists: current.watchlists.map((watchlist) =>
      watchlist.id === watchlistId ? { ...watchlist, updated_at: nowIso() } : watchlist
    ),
    items: current.items.filter((item) => !(item.watchlist_id === watchlistId && item.movie_slug === movieSlug)),
  }));

  let ops = readPendingOps();
  const watchlist = getLocalWatchlistsState().watchlists.find((entry) => entry.id === watchlistId);
  if (watchlist && watchlist.list_type !== "system") {
    ops = enqueueUpsertWatchlist(ops, watchlist);
  }
  writePendingOps(enqueueRemoveMovie(ops, watchlistId, movieSlug, isFavoritesWatchlist));
  if (!options?.deferSync) {
    await flushPendingWatchlistSync();
  }
}

export async function removeWatchlistItems(watchlistId: string, movieSlugs: string[]): Promise<void> {
  for (const movieSlug of movieSlugs) {
    await removeMovieFromWatchlist(watchlistId, movieSlug, { deferSync: true });
  }
  await flushPendingWatchlistSync();
}

export async function copyWatchlistItems(options: MoveWatchlistItemsOptions): Promise<void> {
  const { movieSlugs, fromWatchlistId, toWatchlistId } = options;
  if (!fromWatchlistId || !toWatchlistId || movieSlugs.length === 0) return;

  const state = getLocalWatchlistsState();
  const sourceItems = state.items.filter((item) => item.watchlist_id === fromWatchlistId && movieSlugs.includes(item.movie_slug));
  if (sourceItems.length === 0) return;

  for (const sourceItem of sourceItems) {
    const asMovie: Movie = {
      slug: sourceItem.movie_slug,
      name: sourceItem.movie_name,
      poster_url: sourceItem.poster_url,
      thumb_url: sourceItem.thumb_url,
      origin_name: sourceItem.origin_name,
      current_episode: sourceItem.current_episode,
      episode_current: sourceItem.episode_current,
      year: sourceItem.year,
    };
    await addMovieToWatchlist(toWatchlistId, asMovie, {
      note: sourceItem.note || "",
      deferSync: true,
    });
  }
  if (!options.copy) {
    await removeWatchlistItems(fromWatchlistId, sourceItems.map((item) => item.movie_slug));
    return;
  }
  await flushPendingWatchlistSync();
}

export async function moveWatchlistItems(options: MoveWatchlistItemsOptions): Promise<void> {
  await copyWatchlistItems({ ...options, copy: false });
}

export async function reorderWatchlistItems({ watchlistId, orderedMovieSlugs }: ReorderWatchlistItemsOptions): Promise<void> {
  if (!watchlistId || orderedMovieSlugs.length === 0) return;
  const orderMap = new Map(orderedMovieSlugs.map((slug, index) => [slug, index + 1]));
  let updatedItems: WatchlistItem[] = [];

  updateLocalWatchlistState((state) => {
    updatedItems = state.items.map((item) => {
      if (item.watchlist_id !== watchlistId) return item;
      if (!orderMap.has(item.movie_slug)) return item;
      return normalizeWatchlistItem({
        ...item,
        sort_order: orderMap.get(item.movie_slug) ?? item.sort_order ?? 0,
        updated_at: nowIso(),
      }, 0);
    });
    return {
      watchlists: state.watchlists.map((watchlist) =>
        watchlist.id === watchlistId ? { ...watchlist, updated_at: nowIso() } : watchlist
      ),
      items: sortWatchlistItems(updatedItems),
    };
  });

  let ops = readPendingOps();
  updatedItems
    .filter((item) => item.watchlist_id === watchlistId && orderMap.has(item.movie_slug))
    .forEach((item) => {
      ops = enqueueAddMovie(ops, watchlistId, buildWatchlistItemSnapshot(item));
    });
  const watchlist = getLocalWatchlistsState().watchlists.find((entry) => entry.id === watchlistId);
  if (watchlist && watchlist.list_type !== "system") {
    ops = enqueueUpsertWatchlist(ops, watchlist);
  }
  writePendingOps(ops);
  const userId = await resolveCloudUserId();
  if (!userId) return;
  try {
    await syncWatchlistsWithCloud({ userId });
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

export async function syncWatchlistsWithCloud(options: WatchlistSyncOptions = {}): Promise<void> {
  const userId = await resolveCloudUserId(options);
  const localState = getLocalWatchlistsState();
  if (!userId) {
    writeLocalState(localState);
    return;
  }

  let pendingOps = readPendingOps();
  const cloudEnabled = getRuntimeStatus()?.config.cloudEnabled ?? true;
  markCloudSyncDomainPending("watchlists", {
    pendingCount: pendingOps.length,
    cloudUserId: userId,
    cloudEnabled,
    retryable: true,
  });
  beginCloudSyncDomain("watchlists", {
    pendingCount: pendingOps.length,
    cloudUserId: userId,
    cloudEnabled,
  });
  const cloudStateForConflicts = pendingOps.length > 0
    ? await fetchCloudState(userId).catch(() => null)
    : null;
  const cloudWatchlistById = new Map(
    (cloudStateForConflicts?.watchlists || []).map((watchlist) => [watchlist.id, watchlist])
  );
  const cloudItemByKey = new Map(
    (cloudStateForConflicts?.items || []).map((item) => [`${item.watchlist_id}__${item.movie_slug}`, item])
  );

  if (pendingOps.length === 0) {
    try {
      const cloudState = await fetchCloudState(userId);
      const activeCloudState = filterActiveCloudState(cloudState);
      const merged = ensureDefaultWatchlist(
        isCloudAuthoritative(options) ? activeCloudState : mergeCloudStateWithLocal(activeCloudState, localState)
      );
      writeLocalState(merged);
      completeCloudSyncDomain("watchlists", {
        pendingCount: 0,
        cloudUserId: userId,
        cloudEnabled,
      });
      return;
    } catch (error) {
      writeLocalState(localState);
      failCloudSyncDomain("watchlists", error, {
        pendingCount: 0,
        cloudUserId: userId,
        cloudEnabled,
        retryable: true,
      });
      return;
    }
  }

  let workingState = localState;
  const remainingOps: WatchlistPendingOp[] = [];
  let firstSyncError: unknown = null;

  for (let index = 0; index < pendingOps.length; index += 1) {
    const op = pendingOps[index];
    let opForRetry = op;
    try {
      if (op.type === "create-watchlist") {
        const created = await createOrFindCloudWatchlist(userId, {
          id: op.localWatchlistId,
          name: op.name,
          description: op.description,
          is_private: op.is_private,
          icon: op.icon,
          accent: op.accent,
          sort_order: op.sort_order,
          list_type: op.list_type,
        });
        workingState = remapWatchlistIdInState(workingState, op.localWatchlistId, created.id);
        pendingOps = remapWatchlistIdInOps(pendingOps, op.localWatchlistId, created.id);
        opForRetry = remapWatchlistIdInOps([opForRetry], op.localWatchlistId, created.id)[0] || opForRetry;
        writeLocalState(workingState);
        continue;
      }

      if (op.type === "delete-watchlist") {
        if (!isCloudWatchlistId(op.watchlistId)) {
          continue;
        }
        const cloudWatchlist = cloudWatchlistById.get(op.watchlistId);
        if (cloudWatchlist && !isDeleted(cloudWatchlist) && isCloudNewer(cloudWatchlist.updated_at, op.deleted_at)) {
          continue;
        }
        await deleteCloudWatchlist(userId, op.watchlistId, op.deleted_at || nowIso());
        continue;
      }

      if (op.type === "upsert-watchlist") {
        let watchlistId = op.watchlistId;
        if (!isCloudWatchlistId(watchlistId)) {
          const resolved = await ensureCloudWatchlistId(userId, workingState, pendingOps, watchlistId);
          workingState = resolved.state;
          pendingOps = resolved.ops;
          opForRetry = remapWatchlistIdInOps([opForRetry], watchlistId, resolved.watchlistId)[0] || opForRetry;
          watchlistId = resolved.watchlistId;
        }
        const cloudWatchlist = cloudWatchlistById.get(watchlistId);
        if (cloudWatchlist && mutationTimestampMs(cloudWatchlist) > timestampMs(op.updated_at)) {
          continue;
        }
        await upsertCloudWatchlist(userId, {
          id: watchlistId,
          name: op.name,
          description: op.description,
          is_private: op.is_private,
          icon: op.icon,
          accent: op.accent,
          sort_order: op.sort_order,
          list_type: op.list_type,
          updated_at: op.updated_at,
        });
        continue;
      }

      if (op.type === "add-movie") {
        let watchlistId = op.watchlistId;
        if (!isCloudWatchlistId(watchlistId)) {
          const resolved = await ensureCloudWatchlistId(userId, workingState, pendingOps, watchlistId);
          workingState = resolved.state;
          pendingOps = resolved.ops;
          opForRetry = remapWatchlistIdInOps([opForRetry], watchlistId, resolved.watchlistId)[0] || opForRetry;
          watchlistId = resolved.watchlistId;
        }
        const cloudItem = cloudItemByKey.get(`${watchlistId}__${op.movie_slug}`);
        if (cloudItem && mutationTimestampMs(cloudItem) > timestampMs(op.updated_at)) {
          continue;
        }
        await upsertCloudWatchlistItem(userId, watchlistId, {
          movie_slug: op.movie_slug,
          movie_name: op.movie_name,
          poster_url: op.poster_url,
          thumb_url: op.thumb_url,
          origin_name: op.origin_name,
          current_episode: op.current_episode,
          episode_current: op.episode_current,
          year: op.year,
          saved_at: op.saved_at,
          updated_at: op.updated_at,
          sort_order: op.sort_order,
          note: op.note || "",
        });
        continue;
      }

      let watchlistId = op.watchlistId;
      if (!isCloudWatchlistId(watchlistId)) {
        const resolved = await ensureCloudWatchlistId(userId, workingState, pendingOps, watchlistId);
        workingState = resolved.state;
        pendingOps = resolved.ops;
        opForRetry = remapWatchlistIdInOps([opForRetry], watchlistId, resolved.watchlistId)[0] || opForRetry;
        watchlistId = resolved.watchlistId;
      }
      const cloudItem = cloudItemByKey.get(`${watchlistId}__${op.movie_slug}`);
      if (cloudItem && !isDeleted(cloudItem) && isCloudNewer(cloudItem.updated_at || cloudItem.added_at, op.removed_at)) {
        continue;
      }
      await deleteCloudWatchlistItem(userId, watchlistId, op.movie_slug, op.removed_at || nowIso());
      if (op.remove_from_favorites) {
        await deleteCloudFavorite(userId, op.movie_slug, op.removed_at || nowIso());
      }
    } catch (error) {
      firstSyncError ??= error;
      remainingOps.push(opForRetry);
    }
  }

  writePendingOps(remainingOps);

  if (remainingOps.length > 0) {
    writeLocalState(workingState);
    const detail = getErrorMessage(firstSyncError);
    failCloudSyncDomain("watchlists", firstSyncError || new Error("Không thể đồng bộ toàn bộ watchlist lên cloud."), {
      pendingCount: remainingOps.length,
      cloudUserId: userId,
      cloudEnabled,
      retryable: true,
    });
    throw new Error(detail
      ? `Không thể đồng bộ toàn bộ watchlist lên cloud: ${detail}`
      : "Không thể đồng bộ toàn bộ watchlist lên cloud.");
  }

  const authoritativeCloud = filterActiveCloudState(await fetchCloudState(userId));
  const authoritative = ensureDefaultWatchlist(
    isCloudAuthoritative(options) ? authoritativeCloud : mergeCloudStateWithLocal(authoritativeCloud, workingState)
  );
  writeLocalState(authoritative);
  completeCloudSyncDomain("watchlists", {
    pendingCount: 0,
    cloudUserId: userId,
    cloudEnabled,
  });
}

export function migrateGuestWatchlistsToAccount(userId: string): void {
  if (!userId || hasCompletedGuestImport(WATCHLISTS_GUEST_IMPORT_DOMAIN, userId)) {
    return;
  }

  const guestWatchlists = readScopedStorageValueForUser<Watchlist[]>(WATCHLISTS_KEY, null, []);
  const guestItems = readScopedStorageValueForUser<WatchlistItem[]>(WATCHLIST_ITEMS_KEY, null, []);
  const currentState = getLocalWatchlistsState();
  const currentPending = readPendingOps();

  let nextState = currentState;
  let nextPending = currentPending;
  const guestCustomLists = (Array.isArray(guestWatchlists) ? guestWatchlists : [])
    .filter((watchlist) => watchlist.name?.trim().toLowerCase() !== DEFAULT_WATCHLIST_NAME.toLowerCase());

  for (const guestWatchlist of guestCustomLists) {
    const alreadyExists = nextState.watchlists.some((watchlist) => watchlist.name.trim().toLowerCase() === guestWatchlist.name.trim().toLowerCase());
    if (alreadyExists) {
      continue;
    }

    const localWatchlist = createLocalWatchlistRecord(guestWatchlist.name, guestWatchlist.description || "", createLocalWatchlistId(), {
      icon: guestWatchlist.icon || "🎬",
      accent: guestWatchlist.accent || buildCustomWatchlistAccent(nextState.watchlists.length),
      is_private: Boolean(guestWatchlist.is_private),
      sort_order: getNextWatchlistSortOrder(nextState.watchlists),
      list_type: "custom",
    });
    nextState = {
      watchlists: sortWatchlists([localWatchlist, ...nextState.watchlists]),
      items: sortWatchlistItems([
        ...guestItems
          .filter((item) => item.watchlist_id === guestWatchlist.id)
          .map((item, index) =>
            normalizeWatchlistItem({
              ...item,
              id: `local-item-${localWatchlist.id}-${item.movie_slug}`,
              watchlist_id: localWatchlist.id,
              sort_order: index + 1,
            }, index)
          ),
        ...nextState.items,
      ]),
    };
    nextPending = enqueueCreateWatchlist(nextPending, localWatchlist);
    guestItems
      .filter((item) => item.watchlist_id === guestWatchlist.id)
      .forEach((item) => {
        nextPending = enqueueAddMovie(nextPending, localWatchlist.id, buildWatchlistItemSnapshot(normalizeWatchlistItem({
          ...item,
          watchlist_id: localWatchlist.id,
        }, 0)));
      });
  }

  writeLocalState(nextState);
  writePendingOps(nextPending);
  markGuestImportCompleted(WATCHLISTS_GUEST_IMPORT_DOMAIN, userId);
}
