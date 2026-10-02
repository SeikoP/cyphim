// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getScopedStorageKey, setActiveStorageUserId } from "../runtime/storage/user-scope";
import type { Movie } from "../types/movie";

const PENDING_KEY = "cyphim_watchlists_pending_ops_v1";
const WATCHLISTS_KEY = "cyphim_watchlists_v1";
const WATCHLIST_ITEMS_KEY = "cyphim_watchlist_items_v1";

const {
  authGetUserSpy,
  fromSpy,
  state,
} = vi.hoisted(() => {
  const makeCloudWatchlistId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
  const state = {
    cloudWatchlists: [] as Array<Record<string, unknown>>,
    cloudItems: [] as Array<Record<string, unknown>>,
    favorites: [] as Movie[],
    failCreateWatchlist: false,
    failItemUpsert: false,
    nextWatchlistIndex: 1,
  };

  const authGetUserSpy = vi.fn(async () => ({ data: { user: { id: "user-1" } } }));
  const fromSpy = vi.fn((table: string) => {
    if (table === "watchlists") {
      const deleteChain: { eq: ReturnType<typeof vi.fn> } = {
        eq: vi.fn((field: string, value: string) => {
          if (field === "id") {
            state.cloudWatchlists = state.cloudWatchlists.filter((item) => item.id !== value);
            state.cloudItems = state.cloudItems.filter((item) => item.watchlist_id !== value);
            return Promise.resolve({ error: null });
          }
          return deleteChain;
        }),
      };

      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({ data: state.cloudWatchlists, error: null })),
          })),
        })),
        insert: vi.fn((payload: Record<string, unknown>) => ({
          select: vi.fn(() => ({
            single: vi.fn(async () => {
              if (state.failCreateWatchlist) {
                return { data: null, error: new Error("create failed") };
              }
              const created = {
                id: makeCloudWatchlistId(state.nextWatchlistIndex++),
                user_id: payload.user_id,
                name: payload.name,
                description: payload.description,
                is_private: payload.is_private,
                icon: payload.icon,
                accent: payload.accent,
                sort_order: payload.sort_order,
                list_type: payload.list_type,
                created_at: "2026-04-28T10:00:00.000Z",
                updated_at: "2026-04-28T10:00:00.000Z",
              };
              state.cloudWatchlists = [created, ...state.cloudWatchlists];
              return { data: created, error: null };
            }),
          })),
        })),
        upsert: vi.fn(async (payload: Record<string, unknown>) => {
          const next = {
            id: payload.id,
            user_id: payload.user_id,
            name: payload.name,
            description: payload.description,
            is_private: payload.is_private,
            icon: payload.icon,
            accent: payload.accent,
            sort_order: payload.sort_order,
            list_type: payload.list_type,
            created_at: "2026-04-28T10:00:00.000Z",
            updated_at: "2026-04-28T10:15:00.000Z",
          };
          state.cloudWatchlists = [
            next,
            ...state.cloudWatchlists.filter((item) => item.id !== payload.id),
          ];
          return { error: null };
        }),
        delete: vi.fn(() => deleteChain),
      };
    }

    if (table === "watchlist_items") {
      const deleteCriteria: { watchlist_id?: string; movie_slug?: string } = {};
      const deleteChain = {
        eq: vi.fn((field: string, value: string) => {
          if (field === "watchlist_id" || field === "movie_slug") {
            deleteCriteria[field] = value;
          }
          if (deleteCriteria.watchlist_id && deleteCriteria.movie_slug) {
            state.cloudItems = state.cloudItems.filter(
              (item) =>
                !(
                  item.watchlist_id === deleteCriteria.watchlist_id &&
                  item.movie_slug === deleteCriteria.movie_slug
                )
            );
            deleteCriteria.watchlist_id = undefined;
            deleteCriteria.movie_slug = undefined;
            return Promise.resolve({ error: null });
          }
          return deleteChain;
        }),
      };

      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(async () => ({ data: state.cloudItems, error: null })),
          })),
        })),
        upsert: vi.fn(async (payload: Record<string, unknown>) => {
          if (state.failItemUpsert) {
            return { error: new Error("item upsert failed") };
          }
          const next = {
            id: `${payload.watchlist_id}-${payload.movie_slug}`,
            watchlist_id: payload.watchlist_id,
            movie_slug: payload.movie_slug,
            movie_name: payload.movie_name,
            poster_url: payload.poster_url,
            thumb_url: payload.thumb_url,
            origin_name: payload.origin_name,
            current_episode: payload.current_episode,
            episode_current: payload.episode_current,
            year: payload.year,
            saved_at: payload.saved_at,
            updated_at: payload.updated_at,
            deleted_at: payload.deleted_at,
            sort_order: payload.sort_order,
            note: payload.note,
            added_at: "2026-04-28T10:05:00.000Z",
          };
          state.cloudItems = [
            next,
            ...state.cloudItems.filter(
              (item) => !(item.watchlist_id === payload.watchlist_id && item.movie_slug === payload.movie_slug)
            ),
          ];
          return { error: null };
        }),
        delete: vi.fn(() => deleteChain),
      };
    }

    if (table === "favorites") {
      return {
        delete: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(async () => ({ error: null })),
          })),
        })),
      };
    }

    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn(async () => ({ data: [], error: null })),
        })),
      })),
      upsert: vi.fn(async () => ({ error: null })),
      delete: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
    };
  });

  return {
    authGetUserSpy,
    fromSpy,
    state,
  };
});

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: authGetUserSpy,
    },
    from: fromSpy,
  },
}));

vi.mock("./library", () => ({
  getFavorites: () => state.favorites,
  removeFavoriteBySlug: vi.fn(() => true),
}));

import {
  addMovieToWatchlist,
  cloudCreateWatchlist,
  cloudDeleteWatchlist,
  copyWatchlistItems,
  getLocalWatchlistsState,
  moveWatchlistItems,
  removeMovieFromWatchlist,
  reorderWatchlistItems,
  reorderWatchlists,
  syncWatchlistsWithCloud,
  updateWatchlist,
} from "./watchlists";

const MOVIE: Movie = {
  slug: "nguoi-phan-xu",
  name: "Người Phán Xử",
  poster_url: "poster.jpg",
  thumb_url: "thumb.jpg",
  origin_name: "The Arbitrator",
  current_episode: "Tập 47",
  episode_current: "47/47",
  year: 2017,
};

describe("watchlists sync", () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveStorageUserId("user-1");
    state.cloudWatchlists = [];
    state.cloudItems = [];
    state.favorites = [];
    state.failCreateWatchlist = false;
    state.failItemUpsert = false;
    state.nextWatchlistIndex = 1;
    authGetUserSpy.mockClear();
    fromSpy.mockClear();
  });

  it("keeps local watchlist mutations through sync and reconciles with cloud", async () => {
    const created = await cloudCreateWatchlist("Đêm phim", "Xem cuối tuần");
    expect(created?.name).toBe("Đêm phim");

    const createdWatchlist = getLocalWatchlistsState().watchlists.find((item) => item.name === "Đêm phim");
    expect(createdWatchlist).toBeTruthy();

    await addMovieToWatchlist(createdWatchlist!.id, MOVIE);
    await syncWatchlistsWithCloud();

    expect(state.cloudWatchlists.some((item) => item.name === "Đêm phim")).toBe(true);
    expect(state.cloudItems.some((item) => item.movie_slug === MOVIE.slug)).toBe(true);
    expect(state.cloudItems.find((item) => item.movie_slug === MOVIE.slug)?.thumb_url).toBe("thumb.jpg");
    expect(state.cloudItems.find((item) => item.movie_slug === MOVIE.slug)?.current_episode).toBe("Tập 47");

    const syncedWatchlist = getLocalWatchlistsState().watchlists.find((item) => item.name === "Đêm phim");
    expect(syncedWatchlist?.id).toMatch(/^00000000-0000-4000-8000-\d{12}$/);

    await removeMovieFromWatchlist(syncedWatchlist!.id, MOVIE.slug);
    await syncWatchlistsWithCloud();
    expect(state.cloudItems.some((item) => item.movie_slug === MOVIE.slug && !item.deleted_at)).toBe(false);

    await cloudDeleteWatchlist(syncedWatchlist!.id);
    await syncWatchlistsWithCloud();
    expect(state.cloudWatchlists.some((item) => item.name === "Đêm phim")).toBe(false);
  });

  it("maps the default system watchlist to a cloud uuid before syncing items", async () => {
    const defaultWatchlist = getLocalWatchlistsState().watchlists.find((item) => item.name === "Yêu thích");
    expect(defaultWatchlist?.id.startsWith("local-favorites-")).toBe(true);

    await addMovieToWatchlist(defaultWatchlist!.id, MOVIE);
    await syncWatchlistsWithCloud();

    const cloudDefault = state.cloudWatchlists.find((item) => item.name === "Yêu thích");
    expect(cloudDefault?.id).toMatch(/^00000000-0000-4000-8000-\d{12}$/);
    expect(state.cloudItems.find((item) => item.movie_slug === MOVIE.slug)?.watchlist_id).toBe(cloudDefault?.id);

    const localDefault = getLocalWatchlistsState().watchlists.find((item) => item.name === "Yêu thích");
    expect(localDefault?.id).toBe(cloudDefault?.id);
  });

  it("backfills the default favorites watchlist from local favorites when it already exists", () => {
    state.favorites = [MOVIE];
    localStorage.setItem(getScopedStorageKey(WATCHLISTS_KEY), JSON.stringify([
      {
        id: "local-favorites-existing",
        name: "Yêu thích",
        description: "Danh sách yêu thích mặc định",
        is_private: false,
        icon: "❤",
        accent: "rose",
        sort_order: -1000,
        list_type: "system",
        created_at: "2026-04-28T09:00:00.000Z",
        updated_at: "2026-04-28T09:00:00.000Z",
      },
    ]));
    localStorage.setItem(getScopedStorageKey(WATCHLIST_ITEMS_KEY), JSON.stringify([]));

    const localState = getLocalWatchlistsState();

    expect(localState.items).toEqual([
      expect.objectContaining({
        watchlist_id: "local-favorites-existing",
        movie_slug: MOVIE.slug,
        movie_name: MOVIE.name,
        poster_url: "poster.jpg",
        thumb_url: "thumb.jpg",
        current_episode: "Tập 47",
        episode_current: "47/47",
      }),
    ]);
  });

  it("keeps a remapped pending item and reports the cloud detail when item sync fails", async () => {
    const defaultWatchlist = getLocalWatchlistsState().watchlists.find((item) => item.name === "Yêu thích");
    state.failItemUpsert = true;

    await addMovieToWatchlist(defaultWatchlist!.id, MOVIE);

    await expect(syncWatchlistsWithCloud()).rejects.toThrow(
      "Không thể đồng bộ toàn bộ watchlist lên cloud: item upsert failed",
    );

    const pendingAfterFailure = JSON.parse(localStorage.getItem(getScopedStorageKey(PENDING_KEY)) || "[]");
    const cloudDefault = state.cloudWatchlists.find((item) => item.name === "Yêu thích");
    expect(pendingAfterFailure).toEqual([
      expect.objectContaining({
        type: "add-movie",
        watchlistId: cloudDefault?.id,
        movie_slug: MOVIE.slug,
      }),
    ]);

    state.failItemUpsert = false;
    await syncWatchlistsWithCloud();
    expect(JSON.parse(localStorage.getItem(getScopedStorageKey(PENDING_KEY)) || "[]")).toHaveLength(0);
  });

  it("does not let a stale pending item add revive a deleted cloud tombstone", async () => {
    const cloudId = "00000000-0000-4000-8000-000000000777";
    state.cloudWatchlists = [
      {
        id: cloudId,
        user_id: "user-1",
        name: "Cloud list",
        description: "",
        is_private: false,
        icon: "🎬",
        accent: "ember",
        sort_order: 1,
        list_type: "custom",
        created_at: "2026-04-28T09:00:00.000Z",
        updated_at: "2026-04-28T09:00:00.000Z",
      },
    ];
    state.cloudItems = [
      {
        id: `${cloudId}-${MOVIE.slug}`,
        watchlist_id: cloudId,
        movie_slug: MOVIE.slug,
        movie_name: MOVIE.name,
        added_at: "2026-04-28T09:00:00.000Z",
        updated_at: "2026-04-28T10:05:00.000Z",
        deleted_at: "2026-04-28T10:05:00.000Z",
      },
    ];
    localStorage.setItem(getScopedStorageKey(WATCHLISTS_KEY), JSON.stringify(state.cloudWatchlists));
    localStorage.setItem(
      getScopedStorageKey(WATCHLIST_ITEMS_KEY),
      JSON.stringify([{ ...state.cloudItems[0], deleted_at: null, updated_at: "2026-04-28T10:00:00.000Z" }]),
    );
    localStorage.setItem(
      getScopedStorageKey(PENDING_KEY),
      JSON.stringify([
        {
          type: "add-movie",
          watchlistId: cloudId,
          movie_slug: MOVIE.slug,
          movie_name: MOVIE.name,
          poster_url: MOVIE.poster_url,
          thumb_url: MOVIE.thumb_url,
          origin_name: MOVIE.origin_name,
          current_episode: MOVIE.current_episode,
          episode_current: MOVIE.episode_current,
          year: MOVIE.year,
          saved_at: "2026-04-28T10:00:00.000Z",
          updated_at: "2026-04-28T10:00:00.000Z",
          sort_order: 1,
        },
      ]),
    );

    await syncWatchlistsWithCloud();

    expect(state.cloudItems.some((item) => item.movie_slug === MOVIE.slug && !item.deleted_at)).toBe(false);
    expect(getLocalWatchlistsState().items.some((item) => item.movie_slug === MOVIE.slug)).toBe(false);
    expect(JSON.parse(localStorage.getItem(getScopedStorageKey(PENDING_KEY)) || "[]")).toHaveLength(0);
  });

  it("updates metadata and order for custom watchlists", async () => {
    const first = await cloudCreateWatchlist("A");
    const second = await cloudCreateWatchlist("B");
    expect(first?.id).toBeTruthy();
    expect(second?.id).toBeTruthy();

    await updateWatchlist(first!.id, {
      name: "A prime",
      description: "Updated description",
      is_private: true,
    });
    await reorderWatchlists([second!.id, first!.id]);
    await syncWatchlistsWithCloud();

    expect(state.cloudWatchlists.find((item) => item.id === first!.id)?.name).toBe("A prime");
    expect(state.cloudWatchlists.find((item) => item.id === first!.id)?.description).toBe("Updated description");
    expect(state.cloudWatchlists.find((item) => item.id === first!.id)?.is_private).toBe(true);
    expect(state.cloudWatchlists.find((item) => item.id === second!.id)?.sort_order).toBe(1);
    expect(state.cloudWatchlists.find((item) => item.id === first!.id)?.sort_order).toBe(2);
  });


  it("flushes one cloud sync for a multi-item copy", async () => {
    const source = await cloudCreateWatchlist("Bulk Source");
    const target = await cloudCreateWatchlist("Bulk Target");
    await addMovieToWatchlist(source!.id, MOVIE);
    await addMovieToWatchlist(source!.id, { ...MOVIE, slug: "movie-2", name: "Movie 2" });

    authGetUserSpy.mockClear();
    await copyWatchlistItems({
      fromWatchlistId: source!.id,
      toWatchlistId: target!.id,
      movieSlugs: [MOVIE.slug, "movie-2"],
      copy: true,
    });

    expect(authGetUserSpy).toHaveBeenCalledTimes(1);
    expect(state.cloudItems.filter((item) => item.watchlist_id === target!.id)).toHaveLength(2);
  });

  it("moves, copies, and reorders items without losing metadata", async () => {
    const source = await cloudCreateWatchlist("Source");
    const target = await cloudCreateWatchlist("Target");
    expect(source?.id).toBeTruthy();
    expect(target?.id).toBeTruthy();

    await addMovieToWatchlist(source!.id, MOVIE, { note: "Must watch" });
    await addMovieToWatchlist(source!.id, { ...MOVIE, slug: "movie-2", name: "Movie 2" });
    await addMovieToWatchlist(target!.id, { ...MOVIE, slug: "movie-3", name: "Movie 3" });

    await copyWatchlistItems({
      fromWatchlistId: source!.id,
      toWatchlistId: target!.id,
      movieSlugs: [MOVIE.slug],
      copy: true,
    });

    await moveWatchlistItems({
      fromWatchlistId: source!.id,
      toWatchlistId: target!.id,
      movieSlugs: ["movie-2"],
    });

    await reorderWatchlistItems({
      watchlistId: target!.id,
      orderedMovieSlugs: ["movie-2", MOVIE.slug, "movie-3"],
    });

    await syncWatchlistsWithCloud();
    const localState = getLocalWatchlistsState();

    expect(localState.items.some((item) => item.watchlist_id === target!.id && item.movie_slug === MOVIE.slug)).toBe(true);
    expect(localState.items.some((item) => item.watchlist_id === target!.id && item.movie_slug === "movie-2")).toBe(true);
    expect(localState.items.some((item) => item.watchlist_id === source!.id && item.movie_slug === "movie-2")).toBe(false);
    expect(localState.items.find((item) => item.watchlist_id === target!.id && item.movie_slug === MOVIE.slug)?.note).toBe("Must watch");
    expect(localState.items.find((item) => item.watchlist_id === target!.id && item.movie_slug === "movie-2")?.sort_order).toBe(1);
  });

  it("keeps pending ops until a failed cloud mutation succeeds later", async () => {
    state.failCreateWatchlist = true;

    const created = await cloudCreateWatchlist("Lưu tạm");
    expect(created?.name).toBe("Lưu tạm");
    expect(getLocalWatchlistsState().watchlists.some((item) => item.name === "Lưu tạm")).toBe(true);

    const pendingAfterFailure = JSON.parse(localStorage.getItem(getScopedStorageKey(PENDING_KEY)) || "[]");
    expect(pendingAfterFailure.length).toBeGreaterThan(0);

    state.failCreateWatchlist = false;
    await syncWatchlistsWithCloud();

    const pendingAfterRecovery = JSON.parse(localStorage.getItem(getScopedStorageKey(PENDING_KEY)) || "[]");
    expect(pendingAfterRecovery).toHaveLength(0);
    expect(state.cloudWatchlists.some((item) => item.name === "Lưu tạm")).toBe(true);
  });

  it("lets cloud state replace local-only watchlists in authoritative mode", async () => {
    localStorage.setItem(getScopedStorageKey(WATCHLISTS_KEY), JSON.stringify([
      {
        id: "local-only",
        name: "Local only",
        description: "",
        is_private: false,
        icon: "L",
        accent: "ember",
        sort_order: 1,
        list_type: "custom",
        created_at: "2026-04-27T10:00:00.000Z",
        updated_at: "2026-04-27T10:00:00.000Z",
      },
    ]));
    localStorage.setItem(getScopedStorageKey(WATCHLIST_ITEMS_KEY), JSON.stringify([]));
    state.cloudWatchlists = [
      {
        id: "cloud-list",
        user_id: "user-1",
        name: "Cloud list",
        description: "",
        is_private: false,
        icon: "C",
        accent: "ocean",
        sort_order: 1,
        list_type: "custom",
        created_at: "2026-04-28T10:00:00.000Z",
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchlistsWithCloud({ mode: "cloud-authoritative" });

    const synced = getLocalWatchlistsState();
    expect(synced.watchlists.some((item) => item.name === "Cloud list")).toBe(true);
    expect(synced.watchlists.some((item) => item.name === "Local only")).toBe(false);
  });

  it("does not let a stale pending watchlist update overwrite newer cloud metadata", async () => {
    const cloudId = "00000000-0000-4000-8000-000000000123";
    localStorage.setItem(getScopedStorageKey(WATCHLISTS_KEY), JSON.stringify([
      {
        id: cloudId,
        name: "Local old",
        description: "old",
        is_private: false,
        icon: "L",
        accent: "ember",
        sort_order: 1,
        list_type: "custom",
        created_at: "2026-04-28T09:00:00.000Z",
        updated_at: "2026-04-28T09:00:00.000Z",
      },
    ]));
    localStorage.setItem(getScopedStorageKey(WATCHLIST_ITEMS_KEY), JSON.stringify([]));
    localStorage.setItem(getScopedStorageKey(PENDING_KEY), JSON.stringify([
      {
        type: "upsert-watchlist",
        watchlistId: cloudId,
        name: "Local old",
        description: "old",
        is_private: false,
        icon: "L",
        accent: "ember",
        sort_order: 1,
        list_type: "custom",
        updated_at: "2026-04-28T09:00:00.000Z",
      },
    ]));
    state.cloudWatchlists = [
      {
        id: cloudId,
        user_id: "user-1",
        name: "Cloud newer",
        description: "new",
        is_private: true,
        icon: "C",
        accent: "ocean",
        sort_order: 2,
        list_type: "custom",
        created_at: "2026-04-28T09:00:00.000Z",
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchlistsWithCloud();

    expect(state.cloudWatchlists.find((item) => item.id === cloudId)?.name).toBe("Cloud newer");
    expect(JSON.parse(localStorage.getItem(getScopedStorageKey(PENDING_KEY)) || "[]")).toHaveLength(0);
    expect(getLocalWatchlistsState().watchlists.find((item) => item.id === cloudId)?.name).toBe("Cloud newer");
  });
});
