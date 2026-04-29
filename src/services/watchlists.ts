import { supabase } from "../lib/supabase";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import type { Movie, Watchlist, WatchlistItem } from "../types/movie";
import {
  hasCompletedGuestImport,
  markGuestImportCompleted,
  readScopedStorageValueForUser,
} from "./account-sync";
import { withRetry } from "./cloud";
import { getFavorites, removeFavoriteBySlug } from "./library";

const WATCHLISTS_KEY = "cyphim_watchlists_v1";
const WATCHLIST_ITEMS_KEY = "cyphim_watchlist_items_v1";
const WATCHLIST_PENDING_OPS_KEY = "cyphim_watchlists_pending_ops_v1";
const DEFAULT_WATCHLIST_NAME = "Yêu thích";
const WATCHLISTS_GUEST_IMPORT_DOMAIN = "watchlists";

type LocalWatchlistState = {
  watchlists: Watchlist[];
  items: WatchlistItem[];
};

type WatchlistItemSnapshot = {
  movie_slug: string;
  movie_name: string;
  poster_url: string;
  thumb_url: string;
  origin_name: string;
  current_episode: string;
  episode_current: string;
  year?: number;
};

type WatchlistPendingOp =
  | {
      type: "create-watchlist";
      localWatchlistId: string;
      name: string;
      description: string;
    }
  | {
      type: "delete-watchlist";
      watchlistId: string;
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
    }
  | {
      type: "remove-movie";
      watchlistId: string;
      movie_slug: string;
      remove_from_favorites?: boolean;
    };

function nowIso(): string {
  return new Date().toISOString();
}

function createLocalWatchlistId(): string {
  return `local-watchlist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLocalState(): LocalWatchlistState {
  const watchlists = safeLocalStorageGet<Watchlist[]>(getScopedStorageKey(WATCHLISTS_KEY), []);
  const items = safeLocalStorageGet<WatchlistItem[]>(getScopedStorageKey(WATCHLIST_ITEMS_KEY), []);
  return {
    watchlists: Array.isArray(watchlists) ? watchlists : [],
    items: Array.isArray(items) ? items : [],
  };
}

function writeLocalState(state: LocalWatchlistState): void {
  safeLocalStorageSet(getScopedStorageKey(WATCHLISTS_KEY), state.watchlists);
  safeLocalStorageSet(getScopedStorageKey(WATCHLIST_ITEMS_KEY), state.items);
}

function readPendingOps(): WatchlistPendingOp[] {
  const pending = safeLocalStorageGet<WatchlistPendingOp[]>(getScopedStorageKey(WATCHLIST_PENDING_OPS_KEY), []);
  return Array.isArray(pending) ? pending : [];
}

function writePendingOps(ops: WatchlistPendingOp[]): void {
  safeLocalStorageSet(getScopedStorageKey(WATCHLIST_PENDING_OPS_KEY), ops);
}

function ensureDefaultWatchlist(state: LocalWatchlistState): LocalWatchlistState {
  const existing = state.watchlists.find((w) => w.name.toLowerCase() === DEFAULT_WATCHLIST_NAME.toLowerCase());
  if (existing) return state;

  const fallbackId = `local-favorites-${Date.now()}`;
  const nextWatchlists = [
    {
      id: fallbackId,
      name: DEFAULT_WATCHLIST_NAME,
      description: "Danh sách yêu thích mặc định",
      is_private: false,
      created_at: nowIso(),
      updated_at: nowIso(),
    },
    ...state.watchlists,
  ];

  const favoriteItems = getFavorites()
    .filter((movie) => movie.slug)
    .map((movie) => ({
      id: `local-item-${fallbackId}-${movie.slug}`,
      watchlist_id: fallbackId,
      movie_slug: movie.slug,
      movie_name: movie.name,
      poster_url: movie.poster_url || movie.thumb_url || "",
      thumb_url: movie.thumb_url || movie.poster_url || "",
      origin_name: movie.origin_name || movie.original_name || "",
      current_episode: movie.current_episode || "",
      episode_current: movie.episode_current || "",
      year: movie.year,
      added_at: nowIso(),
    }));

  const nextState = {
    watchlists: nextWatchlists,
    items: [...favoriteItems, ...state.items],
  };
  writeLocalState(nextState);
  return nextState;
}

function createLocalWatchlistRecord(name: string, description = "", id = createLocalWatchlistId()): Watchlist {
  const timestamp = nowIso();
  return {
    id,
    name,
    description,
    is_private: false,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

function createLocalWatchlistItem(watchlistId: string, movie: Movie): WatchlistItem {
  return {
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
    added_at: nowIso(),
  };
}

function buildWatchlistItemSnapshot(movie: Movie): WatchlistItemSnapshot {
  return {
    movie_slug: movie.slug,
    movie_name: movie.name,
    poster_url: movie.poster_url || movie.thumb_url || "",
    thumb_url: movie.thumb_url || movie.poster_url || "",
    origin_name: movie.origin_name || movie.original_name || "",
    current_episode: movie.current_episode || "",
    episode_current: movie.episode_current || "",
    year: movie.year,
  };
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
    watchlists: state.watchlists.map((watchlist) =>
      watchlist.id === oldId
        ? { ...watchlist, id: nextId }
        : watchlist
    ),
    items: state.items.map((item) =>
      item.watchlist_id === oldId
        ? {
            ...item,
            id: item.id.startsWith(`local-item-${oldId}-`) ? `local-item-${nextId}-${item.movie_slug}` : item.id,
            watchlist_id: nextId,
          }
        : item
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
  return [
    ...ops,
    {
      type: "create-watchlist",
      localWatchlistId: watchlist.id,
      name: watchlist.name,
      description: watchlist.description || "",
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

  return [...filtered, { type: "delete-watchlist", watchlistId }];
}

function enqueueAddMovie(ops: WatchlistPendingOp[], watchlistId: string, movie: Movie): WatchlistPendingOp[] {
  const filtered = ops.filter((op) => !(
    op.type === "remove-movie"
    && op.watchlistId === watchlistId
    && op.movie_slug === movie.slug
  ));
  const alreadyQueued = filtered.some((op) =>
    op.type === "add-movie"
    && op.watchlistId === watchlistId
    && op.movie_slug === movie.slug
  );
  if (alreadyQueued || !movie.slug) {
    return filtered;
  }

  return [
    ...filtered,
    {
      type: "add-movie",
      watchlistId,
      ...buildWatchlistItemSnapshot(movie),
    },
  ];
}

function enqueueRemoveMovie(
  ops: WatchlistPendingOp[],
  watchlistId: string,
  movieSlug: string,
  removeFromFavorites = false
): WatchlistPendingOp[] {
  const hadPendingAdd = ops.some((op) =>
    op.type === "add-movie"
    && op.watchlistId === watchlistId
    && op.movie_slug === movieSlug
  );
  const filtered = ops.filter((op) => !(
    op.type === "add-movie"
    && op.watchlistId === watchlistId
    && op.movie_slug === movieSlug
  ));

  if (hadPendingAdd) {
    return filtered;
  }

  const existingRemove = filtered.find((op): op is Extract<WatchlistPendingOp, { type: "remove-movie" }> =>
    op.type === "remove-movie"
    && op.watchlistId === watchlistId
    && op.movie_slug === movieSlug
  );
  if (existingRemove) {
    return filtered.map((op) =>
      op === existingRemove
        ? { ...op, remove_from_favorites: op.remove_from_favorites || removeFromFavorites }
        : op
    );
  }

  return [
    ...filtered,
    {
      type: "remove-movie",
      watchlistId,
      movie_slug: movieSlug,
      remove_from_favorites: removeFromFavorites,
    },
  ];
}

async function fetchCloudState(userId: string): Promise<LocalWatchlistState> {
  const [listsResult, itemsResult] = await Promise.all([
    supabase
      .from("watchlists")
      .select("id,user_id,name,description,is_private,created_at,updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("watchlist_items")
      .select("id,watchlist_id,movie_slug,movie_name,poster_url,thumb_url,origin_name,current_episode,episode_current,year,added_at")
      .eq("user_id", userId)
      .order("added_at", { ascending: false }),
  ]);

  if (listsResult.error || itemsResult.error) {
    throw listsResult.error || itemsResult.error;
  }

  return {
    watchlists: (listsResult.data || []) as Watchlist[],
    items: (itemsResult.data || []) as WatchlistItem[],
  };
}

async function insertCloudWatchlist(userId: string, name: string, description = ""): Promise<Watchlist> {
  const { data, error } = await supabase
    .from("watchlists")
    .insert({
      user_id: userId,
      name: name.trim(),
      description: description.trim(),
      is_private: false,
    })
    .select("id,user_id,name,description,is_private,created_at,updated_at")
    .single();

  if (error || !data) {
    throw error || new Error("Không tạo được watchlist trên cloud.");
  }

  return data as Watchlist;
}

async function deleteCloudWatchlist(userId: string, watchlistId: string): Promise<void> {
  const { error } = await supabase.from("watchlists").delete().eq("user_id", userId).eq("id", watchlistId);
  if (error) {
    throw error;
  }
}

async function upsertCloudWatchlistItem(
  userId: string,
  watchlistId: string,
  item: Pick<WatchlistItem, "movie_slug" | "movie_name" | "poster_url" | "thumb_url" | "origin_name" | "current_episode" | "episode_current" | "year">
): Promise<void> {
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
    };

    let { error } = await supabase.from("watchlist_items").upsert(fullPayload, { onConflict: "watchlist_id,movie_slug" });
    if (
      error &&
      ["thumb_url", "current_episode", "episode_current", "year"].some((column) =>
        String(error?.message || "").includes(column)
      )
    ) {
      const fallbackPayload = {
        user_id: userId,
        watchlist_id: watchlistId,
        movie_slug: item.movie_slug,
        movie_name: item.movie_name,
        poster_url: item.poster_url || "",
        origin_name: item.origin_name || "",
      };
      const retry = await supabase.from("watchlist_items").upsert(fallbackPayload, { onConflict: "watchlist_id,movie_slug" });
      error = retry.error;
    }

    if (error) throw error;
  }, 2);
}

async function deleteCloudWatchlistItem(userId: string, watchlistId: string, movieSlug: string): Promise<void> {
  const { error } = await supabase
    .from("watchlist_items")
    .delete()
    .eq("user_id", userId)
    .eq("watchlist_id", watchlistId)
    .eq("movie_slug", movieSlug);

  if (error) {
    throw error;
  }
}

async function deleteCloudFavorite(userId: string, movieSlug: string): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .delete()
    .eq("user_id", userId)
    .eq("movie_slug", movieSlug);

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
  return state.items.filter((item) => item.watchlist_id === watchlistId);
}

export async function cloudGetWatchlists(): Promise<LocalWatchlistState> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return getLocalWatchlistsState();

  const pendingOps = readPendingOps();
  if (pendingOps.length > 0) {
    return getLocalWatchlistsState();
  }

  try {
    const state = ensureDefaultWatchlist(await fetchCloudState(user.id));
    writeLocalState(state);
    return state;
  } catch {
    return getLocalWatchlistsState();
  }
}

export async function cloudCreateWatchlist(name: string, description = ""): Promise<Watchlist | null> {
  const trimmedName = name.trim();
  if (!trimmedName) return null;

  const watchlist = createLocalWatchlistRecord(trimmedName, description.trim());
  updateLocalWatchlistState((state) => ({
    ...state,
    watchlists: [watchlist, ...state.watchlists],
  }));

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return watchlist;
  }

  writePendingOps(enqueueCreateWatchlist(readPendingOps(), watchlist));
  try {
    await syncWatchlistsWithCloud();
    return getLocalWatchlistsState().watchlists.find((item) => item.name === watchlist.name && item.description === watchlist.description) || watchlist;
  } catch {
    return watchlist;
  }
}

export async function cloudDeleteWatchlist(watchlistId: string): Promise<void> {
  if (!watchlistId) return;

  updateLocalWatchlistState((state) => ({
    watchlists: state.watchlists.filter((watchlist) => watchlist.id !== watchlistId),
    items: state.items.filter((item) => item.watchlist_id !== watchlistId),
  }));

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return;
  }

  writePendingOps(enqueueDeleteWatchlist(readPendingOps(), watchlistId));
  try {
    await syncWatchlistsWithCloud();
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

export async function addMovieToWatchlist(watchlistId: string, movie: Movie): Promise<void> {
  if (!watchlistId || !movie.slug) return;

  const state = getLocalWatchlistsState();
  const alreadyExists = state.items.some((item) => item.watchlist_id === watchlistId && item.movie_slug === movie.slug);
  if (alreadyExists) return;

  updateLocalWatchlistState((current) => ({
    watchlists: current.watchlists,
    items: [createLocalWatchlistItem(watchlistId, movie), ...current.items],
  }));

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return;
  }

  writePendingOps(enqueueAddMovie(readPendingOps(), watchlistId, movie));
  try {
    await syncWatchlistsWithCloud();
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

export async function removeMovieFromWatchlist(watchlistId: string, movieSlug: string): Promise<void> {
  if (!watchlistId || !movieSlug) return;

  const state = getLocalWatchlistsState();
  const targetWatchlist = state.watchlists.find((watchlist) => watchlist.id === watchlistId);
  const isFavoritesWatchlist = targetWatchlist?.name?.trim().toLowerCase() === DEFAULT_WATCHLIST_NAME.toLowerCase();

  if (isFavoritesWatchlist) {
    removeFavoriteBySlug(movieSlug);
  }

  updateLocalWatchlistState((current) => ({
    watchlists: current.watchlists,
    items: current.items.filter((item) => !(item.watchlist_id === watchlistId && item.movie_slug === movieSlug)),
  }));

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return;
  }

  writePendingOps(enqueueRemoveMovie(readPendingOps(), watchlistId, movieSlug, isFavoritesWatchlist));
  try {
    await syncWatchlistsWithCloud();
  } catch {
    // Không chặn UX nếu cloud lỗi.
  }
}

export async function syncWatchlistsWithCloud(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  const localState = getLocalWatchlistsState();
  if (!user) {
    writeLocalState(localState);
    return;
  }

  let pendingOps = readPendingOps();
  if (pendingOps.length === 0) {
    try {
      const cloudState = ensureDefaultWatchlist(await fetchCloudState(user.id));
      writeLocalState(cloudState);
      return;
    } catch {
      writeLocalState(localState);
      return;
    }
  }

  let workingState = localState;
  const remainingOps: WatchlistPendingOp[] = [];

  for (let index = 0; index < pendingOps.length; index += 1) {
    const op = pendingOps[index];
    try {
      if (op.type === "create-watchlist") {
        const created = await insertCloudWatchlist(user.id, op.name, op.description);
        workingState = remapWatchlistIdInState(workingState, op.localWatchlistId, created.id);
        pendingOps = remapWatchlistIdInOps(pendingOps, op.localWatchlistId, created.id);
        writeLocalState(workingState);
        continue;
      }

      if (op.type === "delete-watchlist") {
        await deleteCloudWatchlist(user.id, op.watchlistId);
        continue;
      }

      if (op.type === "add-movie") {
        await upsertCloudWatchlistItem(user.id, op.watchlistId, op);
        continue;
      }

      await deleteCloudWatchlistItem(user.id, op.watchlistId, op.movie_slug);
      if (op.remove_from_favorites) {
        await deleteCloudFavorite(user.id, op.movie_slug);
      }
    } catch {
      remainingOps.push(op);
    }
  }

  writePendingOps(remainingOps);

  if (remainingOps.length > 0) {
    writeLocalState(workingState);
    throw new Error("Không thể đồng bộ toàn bộ watchlist lên cloud.");
  }

  const authoritative = ensureDefaultWatchlist(await fetchCloudState(user.id));
  writeLocalState(authoritative);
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

    const localWatchlist = createLocalWatchlistRecord(guestWatchlist.name, guestWatchlist.description || "");
    nextState = {
      watchlists: [localWatchlist, ...nextState.watchlists],
      items: [
        ...guestItems
          .filter((item) => item.watchlist_id === guestWatchlist.id)
          .map((item) => ({
            ...item,
            id: `local-item-${localWatchlist.id}-${item.movie_slug}`,
            watchlist_id: localWatchlist.id,
          })),
        ...nextState.items,
      ],
    };
    nextPending = enqueueCreateWatchlist(nextPending, localWatchlist);
    guestItems
      .filter((item) => item.watchlist_id === guestWatchlist.id)
      .forEach((item) => {
        nextPending.push({
          type: "add-movie",
          watchlistId: localWatchlist.id,
          movie_slug: item.movie_slug,
          movie_name: item.movie_name,
          poster_url: item.poster_url || "",
          thumb_url: item.thumb_url || "",
          origin_name: item.origin_name || "",
          current_episode: item.current_episode || "",
          episode_current: item.episode_current || "",
          year: item.year,
        });
      });
  }

  writeLocalState(nextState);
  writePendingOps(nextPending);
  markGuestImportCompleted(WATCHLISTS_GUEST_IMPORT_DOMAIN, userId);
}
