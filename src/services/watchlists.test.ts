// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getScopedStorageKey, setActiveStorageUserId } from "../runtime/storage/user-scope";
import type { Movie } from "../types/movie";

const PENDING_KEY = "cyphim_watchlists_pending_ops_v1";

const {
  authGetUserSpy,
  fromSpy,
  state,
} = vi.hoisted(() => {
  const state = {
    cloudWatchlists: [] as Array<Record<string, unknown>>,
    cloudItems: [] as Array<Record<string, unknown>>,
    failCreateWatchlist: false,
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
                id: `cloud-${state.cloudWatchlists.length + 1}`,
                user_id: payload.user_id,
                name: payload.name,
                description: payload.description,
                is_private: payload.is_private,
                created_at: "2026-04-28T10:00:00.000Z",
                updated_at: "2026-04-28T10:00:00.000Z",
              };
              state.cloudWatchlists = [created, ...state.cloudWatchlists];
              return { data: created, error: null };
            }),
          })),
        })),
        delete: vi.fn(() => deleteChain),
      };
    }

    if (table === "watchlist_items") {
      const deleteChain = {
        eq: vi.fn((field: string, value: string) => {
          if (field === "movie_slug") {
            state.cloudItems = state.cloudItems.filter((item) => item.movie_slug !== value);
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
  getFavorites: () => [],
  removeFavoriteBySlug: vi.fn(() => true),
}));

import {
  addMovieToWatchlist,
  cloudCreateWatchlist,
  cloudDeleteWatchlist,
  getLocalWatchlistsState,
  removeMovieFromWatchlist,
  syncWatchlistsWithCloud,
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
    state.failCreateWatchlist = false;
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
    expect(syncedWatchlist?.id.startsWith("cloud-")).toBe(true);

    await removeMovieFromWatchlist(syncedWatchlist!.id, MOVIE.slug);
    await syncWatchlistsWithCloud();
    expect(state.cloudItems.some((item) => item.movie_slug === MOVIE.slug)).toBe(false);

    await cloudDeleteWatchlist(syncedWatchlist!.id);
    await syncWatchlistsWithCloud();
    expect(state.cloudWatchlists.some((item) => item.name === "Đêm phim")).toBe(false);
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
});
