import { supabase } from "../lib/supabase";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import type { Movie, Watchlist, WatchlistItem } from "../types/movie";
import { withRetry } from "./cloud";
import { getFavorites, removeFavoriteBySlug } from "./library";

const WATCHLISTS_KEY = "cyphim_watchlists_v1";
const WATCHLIST_ITEMS_KEY = "cyphim_watchlist_items_v1";
const DEFAULT_WATCHLIST_NAME = "Yêu thích";

type LocalWatchlistState = {
    watchlists: Watchlist[];
    items: WatchlistItem[];
};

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
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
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
            origin_name: movie.origin_name || movie.original_name || "",
            added_at: new Date().toISOString(),
        }));

    const nextState = {
        watchlists: nextWatchlists,
        items: [...favoriteItems, ...state.items],
    };
    writeLocalState(nextState);
    return nextState;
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

    const [listsResult, itemsResult] = await Promise.all([
        supabase
            .from("watchlists")
            .select("id,user_id,name,description,is_private,created_at,updated_at")
            .eq("user_id", user.id)
            .order("updated_at", { ascending: false }),
        supabase
            .from("watchlist_items")
            .select("id,watchlist_id,movie_slug,movie_name,poster_url,origin_name,added_at")
            .eq("user_id", user.id)
            .order("added_at", { ascending: false }),
    ]);

    if (listsResult.error || itemsResult.error) {
        return getLocalWatchlistsState();
    }

    const state = {
        watchlists: (listsResult.data || []) as Watchlist[],
        items: (itemsResult.data || []) as WatchlistItem[],
    };

    writeLocalState(state);
    return ensureDefaultWatchlist(state);
}

export async function cloudCreateWatchlist(name: string, description = ""): Promise<Watchlist | null> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !name.trim()) return null;

    const payload = {
        user_id: user.id,
        name: name.trim(),
        description: description.trim(),
        is_private: false,
    };

    try {
        const { data, error } = await supabase
            .from("watchlists")
            .insert(payload)
            .select("id,user_id,name,description,is_private,created_at,updated_at")
            .single();

        if (error || !data) return null;

        const state = getLocalWatchlistsState();
        const next = {
            ...state,
            watchlists: [data as Watchlist, ...state.watchlists],
        };
        writeLocalState(next);
        return data as Watchlist;
    }
    catch {
        return null;
    }
}

export async function cloudDeleteWatchlist(watchlistId: string): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user || !watchlistId) return;

    await supabase.from("watchlists").delete().eq("user_id", user.id).eq("id", watchlistId);

    const state = getLocalWatchlistsState();
    writeLocalState({
        watchlists: state.watchlists.filter((w) => w.id !== watchlistId),
        items: state.items.filter((item) => item.watchlist_id !== watchlistId),
    });
}

export async function addMovieToWatchlist(watchlistId: string, movie: Movie): Promise<void> {
    if (!watchlistId || !movie.slug) return;

    const state = getLocalWatchlistsState();
    const alreadyExists = state.items.some((item) => item.watchlist_id === watchlistId && item.movie_slug === movie.slug);
    if (alreadyExists) return;

    const localItem: WatchlistItem = {
        id: `local-item-${watchlistId}-${movie.slug}`,
        watchlist_id: watchlistId,
        movie_slug: movie.slug,
        movie_name: movie.name,
        poster_url: movie.poster_url || movie.thumb_url || "",
        origin_name: movie.origin_name || movie.original_name || "",
        added_at: new Date().toISOString(),
    };

    writeLocalState({
        watchlists: state.watchlists,
        items: [localItem, ...state.items],
    });

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    await withRetry(async () => {
        const { error } = await supabase.from("watchlist_items").upsert(
            {
                user_id: user.id,
                watchlist_id: watchlistId,
                movie_slug: movie.slug,
                movie_name: movie.name,
                poster_url: movie.poster_url || movie.thumb_url || "",
                origin_name: movie.origin_name || movie.original_name || "",
            },
            { onConflict: "watchlist_id,movie_slug" }
        );

        if (error) throw error;
    }, 2);
}

export async function removeMovieFromWatchlist(watchlistId: string, movieSlug: string): Promise<void> {
    if (!watchlistId || !movieSlug) return;

    const state = getLocalWatchlistsState();
    const targetWatchlist = state.watchlists.find((watchlist) => watchlist.id === watchlistId);
    const isFavoritesWatchlist = targetWatchlist?.name?.trim().toLowerCase() === DEFAULT_WATCHLIST_NAME.toLowerCase();

    if (isFavoritesWatchlist) {
        removeFavoriteBySlug(movieSlug);
    }

    writeLocalState({
        watchlists: state.watchlists,
        items: state.items.filter((item) => !(item.watchlist_id === watchlistId && item.movie_slug === movieSlug)),
    });

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    if (isFavoritesWatchlist) {
        await supabase
            .from("favorites")
            .delete()
            .eq("user_id", user.id)
            .eq("movie_slug", movieSlug);
    }

    await supabase
        .from("watchlist_items")
        .delete()
        .eq("user_id", user.id)
        .eq("watchlist_id", watchlistId)
        .eq("movie_slug", movieSlug);
}

export async function syncWatchlistsWithCloud(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    const local = getLocalWatchlistsState();
    if (!user) {
        writeLocalState(local);
        return;
    }

    const cloud = await cloudGetWatchlists();

    // Nếu cloud chưa có dữ liệu thì đẩy local lên.
    if (cloud.watchlists.length === 0) {
        for (const watchlist of local.watchlists) {
            const created = await cloudCreateWatchlist(watchlist.name, watchlist.description || "");
            if (!created) continue;
            const localItems = local.items.filter((item) => item.watchlist_id === watchlist.id);
            await Promise.allSettled(localItems.map((item) => addMovieToWatchlist(created.id, {
                slug: item.movie_slug,
                name: item.movie_name,
                poster_url: item.poster_url,
                origin_name: item.origin_name,
            })));
        }
        return;
    }

    // Cloud có dữ liệu thì ưu tiên cloud.
    writeLocalState(cloud);
}
