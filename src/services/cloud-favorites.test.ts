import { beforeEach, describe, expect, it, vi } from "vitest";
import { safeLocalStorageGet } from "../runtime/storage/local-store";

const FAVORITES_PENDING_OPS_KEY = "cyphim_favorites_pending_ops_v1";

const {
  authGetUserSpy,
  fromSpy,
  upsertSpy,
  setFavoritesSpy,
  setCloudFavorites,
  setDeleteShouldFail,
  setLocalFavorites,
  getLocalFavoritesState,
} = vi.hoisted(() => {
  const state = {
    cloudFavorites: [] as Array<Record<string, unknown>>,
    deleteShouldFail: false,
    localFavorites: [] as Array<Record<string, unknown>>,
  };

  const authGetUserSpy = vi.fn(async () => ({ data: { user: { id: "user-1" } } }));
  const upsertSpy = vi.fn(async (payload?: unknown) => {
    if ((payload as { deleted_at?: unknown } | null)?.deleted_at && state.deleteShouldFail) {
      return { error: { message: "delete failed" } };
    }
    return { error: null };
  });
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
          if (state.deleteShouldFail) {
            return Promise.resolve({ error: { message: "delete failed" } });
          }
          return Promise.resolve({ error: null });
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
    setCloudFavorites: (items: Array<Record<string, unknown>>) => {
      state.cloudFavorites = items;
    },
    setDeleteShouldFail: (value: boolean) => {
      state.deleteShouldFail = value;
    },
    setLocalFavorites: (items: Array<Record<string, unknown>>) => {
      state.localFavorites = items;
    },
    getLocalFavoritesState: () => state.localFavorites,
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
  getFavorites: () => getLocalFavoritesState() as never[],
  setFavorites: setFavoritesSpy,
  mergeFavorites: vi.fn(() => []),
}));

import { cloudRemoveFavorite, syncFavoritesWithCloud } from "./cloud";
import { cloudUpsertFavorite } from "./cloud";

describe("cloud favorites sync", () => {
  beforeEach(() => {
    localStorage.clear();
    authGetUserSpy.mockClear();
    fromSpy.mockClear();
    upsertSpy.mockClear();
    setFavoritesSpy.mockClear();
    setCloudFavorites([]);
    setDeleteShouldFail(false);
    setLocalFavorites([]);
  });

  it("removes a queued favorite from cloud and hydrates the fresh snapshot", async () => {
    await cloudRemoveFavorite("movie-1");
    await syncFavoritesWithCloud();

    expect(setFavoritesSpy).toHaveBeenCalledWith([]);
    expect(safeLocalStorageGet(FAVORITES_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("keeps a failed removal queued and does not revive stale cloud favorites", async () => {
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
    setDeleteShouldFail(true);

    await cloudRemoveFavorite("movie-1");

    await expect(syncFavoritesWithCloud()).rejects.toThrow(
      "Không thể đồng bộ toàn bộ mục yêu thích lên cloud.",
    );
    expect(setFavoritesSpy).not.toHaveBeenCalled();
    expect(safeLocalStorageGet(FAVORITES_PENDING_OPS_KEY, [])).toHaveLength(1);
  });

  it("does not let a stale pending removal delete a newer cloud favorite", async () => {
    setCloudFavorites([
      {
        movie_slug: "movie-1",
        movie_name: "Movie 1",
        origin_name: "",
        poster_url: "poster-cloud.jpg",
        thumb_url: "",
        current_episode: "",
        episode_current: "",
        updated_at: "2026-04-28T10:30:00.000Z",
      },
    ]);
    localStorage.setItem(
      FAVORITES_PENDING_OPS_KEY,
      JSON.stringify([
        {
          type: "remove-favorite",
          movieSlug: "movie-1",
          removedAt: "2026-04-28T10:00:00.000Z",
        },
      ]),
    );

    await syncFavoritesWithCloud();

    expect(setFavoritesSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        slug: "movie-1",
        poster_url: "poster-cloud.jpg",
      }),
    ]);
    expect(safeLocalStorageGet(FAVORITES_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("does not let a stale pending add revive a deleted cloud favorite tombstone", async () => {
    setCloudFavorites([
      {
        movie_slug: "movie-1",
        movie_name: "Movie 1",
        origin_name: "",
        poster_url: "",
        thumb_url: "",
        current_episode: "",
        episode_current: "",
        deleted_at: "2026-04-28T10:05:00.000Z",
        updated_at: "2026-04-28T10:05:00.000Z",
      },
    ]);
    localStorage.setItem(
      FAVORITES_PENDING_OPS_KEY,
      JSON.stringify([
        {
          type: "add-favorite",
          movie: { slug: "movie-1", name: "Movie 1" },
          updatedAt: "2026-04-28T10:00:00.000Z",
        },
      ]),
    );

    await syncFavoritesWithCloud();

    expect(upsertSpy).not.toHaveBeenCalled();
    expect(setFavoritesSpy).toHaveBeenCalledWith([]);
    expect(safeLocalStorageGet(FAVORITES_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("flushes a rich favorite snapshot to cloud and hydrates the authoritative record", async () => {
    setLocalFavorites([
      {
        slug: "movie-2",
        name: "Movie 2",
        origin_name: "Movie Two",
        poster_url: "poster-local.jpg",
        thumb_url: "thumb-local.jpg",
        current_episode: "Tập 5",
        episode_current: "5/12",
        year: 2024,
        quality: "4K",
        lang: "VI",
        time: "45 phút",
        total_episodes: 12,
      },
    ]);
    setCloudFavorites([
      {
        movie_slug: "movie-2",
        movie_name: "Movie 2",
        origin_name: "Movie Two",
        poster_url: "poster-cloud.jpg",
        thumb_url: "thumb-cloud.jpg",
        current_episode: "Tập 6",
        episode_current: "6/12",
        year: 2025,
        quality: "1080p",
        lang: "EN",
        time: "50 phút",
        total_episodes: 12,
        updated_at: "2026-04-28T09:00:00.000Z",
      },
    ]);

    await cloudUpsertFavorite({ slug: "movie-2", name: "Movie 2" });
    await syncFavoritesWithCloud();

    const firstCall = upsertSpy.mock.calls[0] as unknown[] | undefined;
    expect(firstCall).toBeTruthy();
    const upsertPayload = firstCall?.[0] as Record<string, unknown>;
    expect(upsertPayload.poster_url).toBe("poster-local.jpg");
    expect(upsertPayload.thumb_url).toBe("thumb-local.jpg");
    expect(upsertPayload.origin_name).toBe("Movie Two");
    expect(upsertPayload.current_episode).toBe("Tập 5");
    expect(upsertPayload.episode_current).toBe("5/12");
    expect(upsertPayload.year).toBe(2024);
    expect(upsertPayload.quality).toBe("4K");
    expect(setFavoritesSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        slug: "movie-2",
        poster_url: "poster-cloud.jpg",
        thumb_url: "thumb-cloud.jpg",
        current_episode: "Tập 6",
        year: 2025,
      }),
    ]);
  });

  it("preserves local TMDB identity when cloud refreshes favorite metadata", async () => {
    setLocalFavorites([
      {
        slug: "agent-kim",
        name: "Agent Kim",
        tmdb: { id: 296206, type: "tv" },
        canonicalMovieKey: "tmdb:296206",
      },
    ]);
    setCloudFavorites([
      {
        movie_slug: "agent-kim",
        movie_name: "Agent Kim",
        poster_url: "poster-cloud.jpg",
        updated_at: "2026-07-19T10:00:00.000Z",
      },
    ]);

    await syncFavoritesWithCloud();

    expect(setFavoritesSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        slug: "agent-kim",
        tmdb: { id: 296206, type: "tv" },
        canonicalMovieKey: "tmdb:296206",
      }),
    ]);
  });
});
