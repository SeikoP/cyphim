import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Movie } from "../types/movie";

const {
  authGetUserSpy,
  fromSpy,
  upsertSpy,
  setFavoritesSpy,
  getFavoritesState,
  setCloudFavorites,
  setDeletePromise,
} = vi.hoisted(() => {
  const state = {
    localFavorites: [] as Movie[],
    cloudFavorites: [] as Array<Record<string, unknown>>,
    deletePromise: Promise.resolve({ error: null }) as Promise<{ error: null }>,
  };

  const authGetUserSpy = vi.fn(async () => ({ data: { user: { id: "user-1" } } }));
  const upsertSpy = vi.fn(async () => ({ error: null }));
  const setFavoritesSpy = vi.fn();

  const fromSpy = vi.fn((table: string) => {
    if (table !== "favorites") {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: vi.fn(async () => ({ data: [], error: null })),
            })),
          })),
        })),
        upsert: upsertSpy,
        delete: vi.fn(() => ({
          eq: vi.fn(() => ({})),
        })),
      };
    }

    const deleteChain: { eq: ReturnType<typeof vi.fn> } = {
      eq: vi.fn((field: string) => {
        if (field === "movie_slug") {
          return state.deletePromise;
        }
        return deleteChain;
      }),
    };

    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(async () => ({ data: state.cloudFavorites, error: null })),
          })),
        })),
      })),
      upsert: upsertSpy,
      delete: vi.fn(() => deleteChain),
    };
  });

  return {
    authGetUserSpy,
    fromSpy,
    upsertSpy,
    setFavoritesSpy,
    getFavoritesState: () => state,
    setCloudFavorites: (items: Array<Record<string, unknown>>) => {
      state.cloudFavorites = items;
    },
    setDeletePromise: (promise: Promise<{ error: null }>) => {
      state.deletePromise = promise;
    },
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

vi.mock("../runtime/recovery/operation-recovery", () => ({
  registerOperationFailure: vi.fn(),
  registerOperationRecovery: vi.fn(),
}));

vi.mock("./notification-prefs", () => ({
  syncNotificationPrefsWithCloud: vi.fn(async () => {}),
}));

vi.mock("./user-settings", () => ({
  syncUserSettings: vi.fn(async () => null),
}));

vi.mock("./watchlists", () => ({
  syncWatchlistsWithCloud: vi.fn(async () => {}),
}));

vi.mock("./library", () => ({
  getContinueWatching: () => [],
  setContinueWatching: vi.fn(),
  mergeContinueWatching: vi.fn(() => []),
  getFavorites: () => getFavoritesState().localFavorites,
  setFavorites: setFavoritesSpy,
  mergeFavorites: (localItems: Movie[], cloudItems: Movie[]) => {
    const map = new Map<string, Movie>();
    for (const movie of cloudItems) {
      if (movie?.slug) map.set(movie.slug, movie);
    }
    for (const movie of localItems) {
      if (movie?.slug) map.set(movie.slug, movie);
    }
    return Array.from(map.values());
  },
}));

import { cloudRemoveFavorite, syncFavoritesWithCloud } from "./cloud";

describe("cloud favorites sync", () => {
  beforeEach(() => {
    authGetUserSpy.mockClear();
    fromSpy.mockClear();
    upsertSpy.mockClear();
    setFavoritesSpy.mockClear();
    getFavoritesState().localFavorites = [];
    setCloudFavorites([]);
    setDeletePromise(Promise.resolve({ error: null }));
  });

  it("does not rehydrate a favorite from cloud while a local removal is pending", async () => {
    setCloudFavorites([
      {
        movie_slug: "movie-1",
        movie_name: "Movie 1",
        origin_name: "",
        poster_url: "poster.jpg",
        thumb_url: "",
        current_episode: "",
        episode_current: "",
        updated_at: "2026-04-28T09:00:00.000Z",
      },
    ]);

    let resolveDelete!: (value: { error: null }) => void;
    const deletePromise = new Promise<{ error: null }>((resolve) => {
      resolveDelete = resolve;
    });
    setDeletePromise(deletePromise);

    const pendingDelete = cloudRemoveFavorite("movie-1");
    await syncFavoritesWithCloud();

    expect(setFavoritesSpy).toHaveBeenCalledWith([]);
    expect(upsertSpy).not.toHaveBeenCalled();

    resolveDelete({ error: null });
    await pendingDelete;
  });
});
