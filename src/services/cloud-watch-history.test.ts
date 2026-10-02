import { beforeEach, describe, expect, it, vi } from "vitest";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";

import type { ContinueWatchingItem } from "./library";

const WATCH_HISTORY_PENDING_OPS_KEY = "cyphim_watch_history_pending_ops_v1";

const {
  authGetUserSpy,
  fromSpy,
  upsertSpy,
  upsertContinueWatchingSpy,
  setContinueWatchingSpy,
  mergeContinueWatchingSpy,
  getMovieDetailSpy,
  state,
} = vi.hoisted(() => {
  const state = {
    cloudItems: [] as Array<Record<string, unknown>>,
    deleteShouldFail: false,
    selectError: null as { message: string } | null,
    upsertShouldFail: false,
    identityColumnsMissing: false,
    localItems: [] as ContinueWatchingItem[],
  };

  const authGetUserSpy = vi.fn(async (): Promise<{ data: { user: { id: string } | null }; error?: unknown }> => ({ data: { user: { id: "user-1" } } }));
  const upsertSpy = vi.fn(async (payload?: unknown, options?: unknown) => {
    void options;
    const row = payload as Record<string, unknown> | null;
    if (state.identityColumnsMissing && row && ("canonical_movie_key" in row || "season_number" in row)) {
      return { error: { code: "PGRST204", message: "Could not find the canonical_movie_key column in the schema cache" } };
    }
    if ((payload as { deleted_at?: unknown } | null)?.deleted_at && state.deleteShouldFail) {
      return { error: { message: "delete failed" } };
    }
    return { error: state.upsertShouldFail ? { message: "upsert failed" } : null };
  });
  const upsertContinueWatchingSpy = vi.fn();
  const setContinueWatchingSpy = vi.fn();
  const mergeContinueWatchingSpy = vi.fn((localItems: ContinueWatchingItem[], cloudItems: ContinueWatchingItem[]) => [...localItems, ...cloudItems]);
  const getMovieDetailSpy = vi.fn<() => Promise<unknown>>(async () => {
    throw new Error("detail unavailable");
  });

  const fromSpy = vi.fn((table: string) => {
    const createWatchHistorySelectChain = () => ({
      eq: vi.fn(() => ({
        order: vi.fn(() => ({
          limit: vi.fn(async (count: number) => ({
            data: state.selectError ? null : state.cloudItems.slice(0, count),
            error: state.selectError,
          })),
          range: vi.fn(async (from: number, to: number) => ({
            data: state.selectError ? null : state.cloudItems.slice(from, to + 1),
            error: state.selectError,
          })),
        })),
      })),
    });

    if (table !== "watch_history") {
      return {
        upsert: vi.fn(async () => ({ error: null })),
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: vi.fn(async () => ({ data: [], error: null })),
            })),
          })),
        })),
        delete: vi.fn(() => ({
          eq: vi.fn(() => ({})),
        })),
      };
    }

    const deleteChain: { eq: ReturnType<typeof vi.fn> } = {
      eq: vi.fn((field: string) => {
        if (field === "episode_key") {
          if (state.deleteShouldFail) {
            return Promise.resolve({ error: { message: "delete failed" } });
          }
          return Promise.resolve({ error: null });
        }
        return deleteChain;
      }),
    };

    return {
      upsert: upsertSpy,
      select: vi.fn(createWatchHistorySelectChain),
      delete: vi.fn(() => deleteChain),
    };
  });

  return {
    authGetUserSpy,
    fromSpy,
    upsertSpy,
    upsertContinueWatchingSpy,
    setContinueWatchingSpy,
    mergeContinueWatchingSpy,
    getMovieDetailSpy,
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

vi.mock("../runtime/recovery/operation-recovery", () => ({
  registerOperationFailure: vi.fn(),
  registerOperationRecovery: vi.fn(),
}));

vi.mock("./phimapi/detail", () => ({
  getMovieDetail: getMovieDetailSpy,
}));

vi.mock("./library", () => ({
  getContinueWatching: () => state.localItems,
  findContinueWatchingItem: vi.fn((movieSlug: string, episodeName: string, episodeSlug?: string) => (
    state.localItems.find((item) => (
      item.movieSlug === movieSlug &&
      (episodeSlug ? item.episodeSlug === episodeSlug : item.episodeName === episodeName)
    )) || null
  )),
  resolveContinueEpisodeKey: (episodeName: string, episodeSlug?: string) => episodeSlug || episodeName,
  upsertContinueWatching: upsertContinueWatchingSpy,
  setContinueWatching: setContinueWatchingSpy,
  mergeContinueWatching: mergeContinueWatchingSpy,
  getFavorites: () => [],
  setFavorites: vi.fn(),
  mergeFavorites: vi.fn(() => []),
}));

import {
  clearActiveWatchProgressSession,
  cloudGetWatchHistory,
  cloudRemoveWatchHistory,
  cloudUpsertWatchHistory,
  recordWatchProgress,
  syncWatchHistoryWithCloud,
} from "./cloud";
import { clearWatchHistorySyncStatus, getWatchHistorySyncStatus } from "./watch-history-sync-status";

describe("cloud watch history sync", () => {
  beforeEach(() => {
    localStorage.clear();
    authGetUserSpy.mockReset();
    authGetUserSpy.mockResolvedValue({ data: { user: { id: "user-1" } } });
    fromSpy.mockClear();
    upsertSpy.mockClear();
    upsertContinueWatchingSpy.mockClear();
    setContinueWatchingSpy.mockClear();
    mergeContinueWatchingSpy.mockClear();
    getMovieDetailSpy.mockClear();
    getMovieDetailSpy.mockRejectedValue(new Error("detail unavailable"));
    state.cloudItems = [];
    state.deleteShouldFail = false;
    state.selectError = null;
    state.upsertShouldFail = false;
    state.identityColumnsMissing = false;
    state.localItems = [];
    clearActiveWatchProgressSession();
    clearWatchHistorySyncStatus();
  });

  it("falls back to the legacy watch-history payload before the identity migration is applied", async () => {
    state.identityColumnsMissing = true;
    const item: ContinueWatchingItem = {
      movieSlug: "show-season-2",
      canonicalMovieKey: "tmdb:900",
      seasonNumber: 2,
      movieName: "Show",
      posterUrl: "poster.jpg",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      episodeKey: "season-2:tap-1",
      currentTime: 120,
      resumeTime: 120,
      duration: 1200,
      updatedAt: Date.parse("2026-10-02T03:00:00.000Z"),
    };

    await cloudUpsertWatchHistory(item);

    expect(upsertSpy).toHaveBeenCalledTimes(2);
    expect(upsertSpy.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      canonical_movie_key: "tmdb:900",
      season_number: 2,
      episode_key: "season-2:tap-1",
    }));
    expect(upsertSpy.mock.calls[1]?.[0]).not.toHaveProperty("canonical_movie_key");
    expect(upsertSpy.mock.calls[1]?.[0]).not.toHaveProperty("season_number");
  });

  it("uses a supplied user id without calling Supabase Auth again", async () => {
    await syncWatchHistoryWithCloud({ userId: "user-1" });

    expect(authGetUserSpy).not.toHaveBeenCalled();
    expect(fromSpy).toHaveBeenCalledWith("watch_history");
  });

  it("flushes a queued upsert before hydrating the cloud snapshot", async () => {
    const item: ContinueWatchingItem = {
      movieSlug: "nguoi-phan-xu",
      canonicalMovieKey: "tmdb:777",
      seasonNumber: 2,
      movieName: "Người Phán Xử",
      posterUrl: "poster-local.jpg",
      thumbUrl: "thumb-local.jpg",
      originName: "The Arbitrator",
      year: 2017,
      currentEpisode: "Tập 47",
      episodeCurrent: "47/47",
      episodeName: "Tập 1A",
      episodeSlug: "tap-1a",
      embedUrl: "https://embed.local/ep1",
      m3u8Url: "https://stream.local/ep1.m3u8",
      mediaUrl: "asset://episode.mp4",
      mpegtsUrl: "asset://episode.ts",
      subtitleLangUsed: "vi",
      qualityWatched: "1080p",
      deviceName: "Desktop",
      currentTime: 612,
      resumeTime: 613,
      duration: 1560,
      progressSource: "direct",
      updatedAt: 1000,
    };

    state.cloudItems = [
      {
        movie_slug: "nguoi-phan-xu",
        movie_name: "Người Phán Xử",
        poster_url: "poster-cloud.jpg",
        thumb_url: "thumb-cloud.jpg",
        origin_name: "The Arbitrator Cloud",
        year: 2018,
        current_episode: "Tập 48",
        episode_current: "48/48",
        episode_name: "Tập 1A",
        episode_slug: "tap-1a",
        embed_url: "https://embed.cloud/ep1",
        m3u8_url: "https://stream.cloud/ep1.m3u8",
        media_url: "asset://cloud.mp4",
        mpegts_url: "asset://cloud.ts",
        current_time_seconds: 613,
        resume_time_seconds: 613,
        duration_seconds: 1200,
        progress_source: "hls",
        subtitle_lang_used: "en",
        quality_watched: "720p",
        device_name: "Phone",
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "nguoi-phan-xu__Tập 1A",
        item,
      },
    ]);

    await syncWatchHistoryWithCloud({ mode: "local-first" });

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "nguoi-phan-xu",
        posterUrl: "poster-cloud.jpg",
        thumbUrl: "thumb-cloud.jpg",
        originName: "The Arbitrator Cloud",
        year: 2018,
        qualityWatched: "720p",
      }),
    ]);
    const upsertPayload = upsertSpy.mock.calls[0]?.[0] as Record<string, unknown>;
    const upsertOptions = upsertSpy.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(upsertPayload.canonical_movie_key).toBe("tmdb:777");
    expect(upsertPayload.season_number).toBe(2);
    expect(upsertPayload.thumb_url).toBe("thumb-local.jpg");
    expect(upsertPayload.origin_name).toBe("The Arbitrator");
    expect(upsertPayload.year).toBe(2017);
    expect(upsertPayload.current_episode).toBe("Tập 47");
    expect(upsertPayload.episode_current).toBe("47/47");
    expect(upsertPayload.media_url).toBe("asset://episode.mp4");
    expect(upsertPayload.mpegts_url).toBe("asset://episode.ts");
    expect(upsertPayload.episode_key).toBe("season-2:tap-1");
    expect(upsertPayload.last_checkpoint_at).toBe(new Date(1000).toISOString());
    expect(upsertOptions.onConflict).toBe("user_id,movie_slug,episode_key");
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("normalizes numeric cloud progress fields before pulling history into local storage", async () => {
    state.cloudItems = [
      {
        movie_slug: "movie-string-progress",
        movie_name: "Movie String Progress",
        poster_url: "poster.jpg",
        episode_name: "Tập 2",
        episode_slug: "tap-2",
        episode_key: "tap-2",
        current_time_seconds: "613",
        resume_time_seconds: "614",
        duration_seconds: "1200",
        progress_version: "7",
        updated_at: "2026-04-28T10:00:00.000Z",
        last_checkpoint_at: "2026-04-28T10:01:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "movie-string-progress",
        episodeName: "Tập 2",
        currentTime: 613,
        resumeTime: 614,
        duration: 1200,
        progressVersion: 7,
        updatedAt: Date.parse("2026-04-28T10:01:00.000Z"),
      }),
    ]);
  });

  it("pulls every active cloud history page instead of stopping at the first 50 rows", async () => {
    state.cloudItems = Array.from({ length: 65 }, (_, index) => ({
      movie_slug: `movie-${index + 1}`,
      movie_name: `Movie ${index + 1}`,
      poster_url: `poster-${index + 1}.jpg`,
      episode_name: "Tập 1",
      episode_slug: "tap-1",
      episode_key: "tap-1",
      current_time_seconds: 120 + index,
      resume_time_seconds: 120 + index,
      duration_seconds: 1800,
      progress_version: index + 1,
      updated_at: "2026-04-28T10:00:00.000Z",
      last_checkpoint_at: "2026-04-28T10:01:00.000Z",
    }));

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(setContinueWatchingSpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ movieSlug: "movie-1" }),
        expect.objectContaining({ movieSlug: "movie-65" }),
      ]),
    );
    expect(setContinueWatchingSpy.mock.calls[0][0]).toHaveLength(65);
  });

  it("upserts watch history directly to cloud without creating local pending ops", async () => {
    const item: ContinueWatchingItem = {
      movieSlug: "movie-direct",
      movieName: "Movie Direct",
      posterUrl: "poster-direct.jpg",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 420,
      resumeTime: 420,
      duration: 1800,
      progressSource: "direct",
      updatedAt: 3000,
    };

    await cloudUpsertWatchHistory(item);

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(upsertContinueWatchingSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        movieSlug: "movie-direct",
        episodeName: "Tập 3",
        episodeKey: "tap-3",
        sessionId: expect.any(String),
      }),
      { forceKeep: undefined },
    );
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("enriches sparse watch history payloads before pushing to cloud", async () => {
    getMovieDetailSpy.mockResolvedValueOnce({
      movie: {
        slug: "movie-sparse",
        name: "Movie Sparse",
        origin_name: "Sparse Origin",
        original_name: "Sparse Original",
        poster_url: "poster-sparse.jpg",
        thumb_url: "thumb-sparse.jpg",
        current_episode: "Tập 3",
        episode_current: "3/12",
        year: 2025,
      },
      episodes: [
        {
          server_name: "VIP",
          server_data: [
            {
              name: "Tập 3",
              slug: "tap-3",
              link_embed: "https://embed.example/tap-3",
              link_m3u8: "https://stream.example/tap-3.m3u8",
            },
          ],
        },
      ],
    });

    await cloudUpsertWatchHistory({
      movieSlug: "movie-sparse",
      movieName: "movie-sparse",
      posterUrl: "",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 420,
      resumeTime: 420,
      duration: 1800,
      updatedAt: 1000,
    });

    const upsertPayload = upsertSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(getMovieDetailSpy).toHaveBeenCalledWith("movie-sparse");
    expect(upsertPayload.movie_name).toBe("Movie Sparse");
    expect(upsertPayload.poster_url).toBe("poster-sparse.jpg");
    expect(upsertPayload.thumb_url).toBe("thumb-sparse.jpg");
    expect(upsertPayload.origin_name).toBe("Sparse Origin");
    expect(upsertPayload.m3u8_url).toBe("https://stream.example/tap-3.m3u8");
    expect(upsertPayload.embed_url).toBe("https://embed.example/tap-3");
  });

  it("sanitizes malformed Android watch progress before pushing to cloud", async () => {
    await cloudUpsertWatchHistory({
      movieSlug: "movie-android",
      movieName: "Movie Android",
      posterUrl: "poster-android.jpg",
      episodeName: "Tập 8",
      episodeSlug: "tap-8",
      currentTime: undefined as unknown as number,
      resumeTime: 315,
      duration: undefined as unknown as number,
      updatedAt: undefined as unknown as number,
    });

    const upsertPayload = upsertSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(upsertPayload.current_time_seconds).toBe(315);
    expect(upsertPayload.resume_time_seconds).toBe(315);
    expect(upsertPayload.duration_seconds).toBe(0);
    expect(upsertPayload.updated_at).toEqual(expect.any(String));
  });

  it("keeps an existing Android duration when a later checkpoint omits duration", async () => {
    state.localItems = [
      {
        movieSlug: "movie-android",
        movieName: "Movie Android",
        posterUrl: "poster-android.jpg",
        episodeName: "Tập 8",
        episodeSlug: "tap-8",
        currentTime: 120,
        resumeTime: 120,
        duration: 1800,
        updatedAt: 1000,
      },
    ];

    await cloudUpsertWatchHistory({
      movieSlug: "movie-android",
      movieName: "Movie Android",
      posterUrl: "poster-android.jpg",
      episodeName: "Tập 8",
      episodeSlug: "tap-8",
      currentTime: 315,
      resumeTime: 315,
      duration: 0,
      updatedAt: 2000,
    });

    const upsertPayload = upsertSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(upsertPayload.current_time_seconds).toBe(315);
    expect(upsertPayload.resume_time_seconds).toBe(315);
    expect(upsertPayload.duration_seconds).toBe(1800);
  });

  it("does not enrich watch history when payload already has metadata and a source", async () => {
    await cloudUpsertWatchHistory({
      movieSlug: "movie-rich",
      movieName: "Movie Rich",
      posterUrl: "poster-rich.jpg",
      thumbUrl: "thumb-rich.jpg",
      originName: "Rich Origin",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      m3u8Url: "https://stream.example/rich.m3u8",
      currentTime: 120,
      resumeTime: 120,
      duration: 1800,
      updatedAt: 1000,
    });

    expect(getMovieDetailSpy).not.toHaveBeenCalled();
  });

  it("surfaces watch history schema errors instead of falling back to legacy reads", async () => {
    state.selectError = { message: "column watch_history.last_checkpoint_at does not exist" };

    await expect(cloudGetWatchHistory({ userId: "user-1" })).rejects.toEqual(state.selectError);
  });

  it("still hydrates cloud history when only pending upserts fail", async () => {
    const localItem: ContinueWatchingItem = {
      movieSlug: "movie-local",
      movieName: "Movie Local",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      currentTime: 120,
      resumeTime: 120,
      duration: 1800,
      updatedAt: 1000,
    };

    state.localItems = [localItem];
    state.cloudItems = [
      {
        movie_slug: "movie-cloud",
        movie_name: "Movie Cloud",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 3",
        episode_slug: "tap-3",
        current_time_seconds: 450,
        resume_time_seconds: 450,
        duration_seconds: 2400,
        progress_source: "direct",
        subtitle_lang_used: "",
        quality_watched: "",
        device_name: "",
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];
    state.upsertShouldFail = true;

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "movie-local__Tập 1",
        item: localItem,
      },
    ]);

    await expect(syncWatchHistoryWithCloud()).rejects.toThrow(
      "Không thể đồng bộ toàn bộ lịch sử xem lên cloud: upsert failed",
    );

    expect(getWatchHistorySyncStatus()).toEqual(
      expect.objectContaining({
        phase: "error",
        pendingCount: 1,
        lastError: "Không thể đồng bộ toàn bộ lịch sử xem lên cloud: upsert failed",
        cloudUserId: "user-1",
      }),
    );
    expect(mergeContinueWatchingSpy).toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ movieSlug: "movie-local" }),
        expect.objectContaining({ movieSlug: "movie-cloud" }),
      ]),
    );
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toHaveLength(1);
  });

  it("keeps pending watch progress and reports auth when Supabase has no user", async () => {
    authGetUserSpy.mockResolvedValueOnce({ data: { user: null }, error: null });
    const item: ContinueWatchingItem = {
      movieSlug: "movie-local",
      movieName: "Movie Local",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 5",
      episodeSlug: "tap-5",
      currentTime: 780,
      resumeTime: 780,
      duration: 1800,
      updatedAt: Date.parse("2026-04-28T10:00:00.000Z"),
    };

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "movie-local__tap-5",
        item,
      },
    ]);

    await expect(syncWatchHistoryWithCloud()).rejects.toThrow(
      "Chưa có phiên đăng nhập Supabase để đồng bộ lịch sử xem.",
    );

    expect(upsertSpy).not.toHaveBeenCalled();
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toHaveLength(1);
    expect(getWatchHistorySyncStatus()).toEqual(
      expect.objectContaining({
        phase: "error",
        pendingCount: 1,
        lastError: "Chưa có phiên đăng nhập Supabase để đồng bộ lịch sử xem.",
        cloudUserId: null,
      }),
    );
  });

  it("uses the cloud snapshot as authoritative by default on desktop sync", async () => {
    state.localItems = [
      {
        movieSlug: "movie-same",
        movieName: "Movie Same",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        currentTime: 120,
        resumeTime: 120,
        duration: 1800,
        updatedAt: Date.parse("2026-04-28T10:05:00.000Z"),
      },
    ];
    state.cloudItems = [
      {
        movie_slug: "movie-same",
        movie_name: "Movie Same",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 3",
        episode_slug: "tap-3",
        current_time_seconds: 450,
        resume_time_seconds: 450,
        duration_seconds: 2400,
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud();

    expect(mergeContinueWatchingSpy).not.toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({ movieSlug: "movie-same", episodeName: "Tập 3" }),
    ]);
  });

  it("hydrates sparse authoritative cloud records with richer local metadata for the same episode", async () => {
    state.localItems = [
      {
        movieSlug: "movie-same",
        movieName: "Movie Same",
        posterUrl: "poster-local.jpg",
        thumbUrl: "thumb-local.jpg",
        originName: "Movie Same Origin",
        currentEpisode: "Tập 6",
        episodeCurrent: "6/12",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        embedUrl: "https://embed.local/tap-3",
        m3u8Url: "https://stream.local/tap-3.m3u8",
        mediaUrl: "asset://tap-3.mp4",
        mpegtsUrl: "asset://tap-3.ts",
        currentTime: 420,
        resumeTime: 420,
        duration: 1800,
        progressSource: "direct",
        subtitleLangUsed: "vi",
        qualityWatched: "1080p",
        updatedAt: Date.parse("2026-04-28T09:59:00.000Z"),
      },
    ];
    state.cloudItems = [
      {
        movie_slug: "movie-same",
        movie_name: "Movie Same",
        poster_url: "",
        thumb_url: "",
        origin_name: "",
        current_episode: "",
        episode_current: "",
        episode_name: "Tập 3",
        episode_slug: "tap-3",
        episode_key: "tap-3",
        embed_url: "",
        m3u8_url: "",
        media_url: "",
        mpegts_url: "",
        current_time_seconds: 780,
        resume_time_seconds: 780,
        duration_seconds: 0,
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(mergeContinueWatchingSpy).not.toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "movie-same",
        episodeName: "Tập 3",
        currentTime: 780,
        resumeTime: 780,
        duration: 1800,
        posterUrl: "poster-local.jpg",
        thumbUrl: "thumb-local.jpg",
        originName: "Movie Same Origin",
        currentEpisode: "Tập 6",
        episodeCurrent: "6/12",
        embedUrl: "https://embed.local/tap-3",
        m3u8Url: "https://stream.local/tap-3.m3u8",
        mediaUrl: "asset://tap-3.mp4",
        mpegtsUrl: "asset://tap-3.ts",
        subtitleLangUsed: "vi",
        qualityWatched: "1080p",
      }),
    ]);
  });

  it("repairs sparse cloud history rows when local cache has the missing duration", async () => {
    state.localItems = [
      {
        movieSlug: "movie-repair",
        movieName: "Movie Repair",
        posterUrl: "poster-local.jpg",
        thumbUrl: "thumb-local.jpg",
        episodeName: "Tập 7",
        episodeSlug: "tap-7",
        currentTime: 420,
        resumeTime: 420,
        duration: 1800,
        progressSource: "native",
        updatedAt: Date.parse("2026-04-28T09:59:00.000Z"),
      },
    ];
    state.cloudItems = [
      {
        movie_slug: "movie-repair",
        movie_name: "Movie Repair",
        poster_url: "",
        thumb_url: "",
        episode_name: "Tập 7",
        episode_slug: "tap-7",
        episode_key: "tap-7",
        current_time_seconds: 780,
        resume_time_seconds: 780,
        duration_seconds: 0,
        progress_source: "native",
        last_checkpoint_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "movie-repair",
        currentTime: 780,
        resumeTime: 780,
        duration: 1800,
      }),
    ]);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    const repairPayload = upsertSpy.mock.calls[0][0] as Record<string, unknown>;
    expect(repairPayload.movie_slug).toBe("movie-repair");
    expect(repairPayload.current_time_seconds).toBe(780);
    expect(repairPayload.resume_time_seconds).toBe(780);
    expect(repairPayload.duration_seconds).toBe(1800);
  });

  it("does not let a lower local checkpoint overwrite a higher cloud checkpoint for the same episode", async () => {
    const staleLocalItem: ContinueWatchingItem = {
      movieSlug: "movie-same",
      movieName: "Movie Same",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 120,
      resumeTime: 120,
      duration: 1800,
      updatedAt: Date.parse("2026-04-28T10:05:00.000Z"),
    };
    state.cloudItems = [
      {
        movie_slug: "movie-same",
        movie_name: "Movie Same",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 3",
        episode_slug: "tap-3",
        episode_key: "tap-3",
        current_time_seconds: 780,
        resume_time_seconds: 780,
        duration_seconds: 1800,
        last_checkpoint_at: "2026-04-28T10:00:00.000Z",
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "movie-same__tap-3",
        item: staleLocalItem,
      },
    ]);

    await syncWatchHistoryWithCloud();

    expect(upsertSpy).not.toHaveBeenCalled();
    expect(mergeContinueWatchingSpy).not.toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "movie-same",
        episodeName: "Tập 3",
        resumeTime: 780,
      }),
    ]);
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("keeps flushed local upserts when an authoritative cloud snapshot is stale", async () => {
    const localItem: ContinueWatchingItem = {
      movieSlug: "movie-local",
      movieName: "Movie Local",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 4",
      episodeSlug: "tap-4",
      currentTime: 320,
      resumeTime: 320,
      duration: 1800,
      updatedAt: Date.parse("2026-04-28T10:00:01.000Z"),
    };
    state.cloudItems = [
      {
        movie_slug: "movie-local",
        movie_name: "Movie Local",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 1",
        episode_slug: "tap-1",
        current_time_seconds: 100,
        resume_time_seconds: 100,
        duration_seconds: 1800,
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "movie-local__Tập 4",
        item: localItem,
      },
    ]);
    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(mergeContinueWatchingSpy).toHaveBeenCalledWith(
      [expect.objectContaining({ movieSlug: "movie-local", episodeName: "Tập 4" })],
      [expect.objectContaining({ movieSlug: "movie-local", episodeName: "Tập 1" })],
    );
    expect(setContinueWatchingSpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ movieSlug: "movie-local", episodeName: "Tập 4" }),
      ]),
    );
  });

  it("keeps a selected episode upsert even when another cloud episode for the same movie is newer", async () => {
    const selectedEpisodeItem: ContinueWatchingItem = {
      movieSlug: "movie-local",
      movieName: "Movie Local",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 80,
      resumeTime: 80,
      duration: 1800,
      updatedAt: Date.parse("2026-04-28T09:59:00.000Z"),
    };
    state.cloudItems = [
      {
        movie_slug: "movie-local",
        movie_name: "Movie Local",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 1",
        episode_slug: "tap-1",
        current_time_seconds: 500,
        resume_time_seconds: 500,
        duration_seconds: 1800,
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "movie-local__Tập 3",
        item: selectedEpisodeItem,
      },
    ]);
    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(mergeContinueWatchingSpy).toHaveBeenCalledWith(
      [expect.objectContaining({ movieSlug: "movie-local", episodeName: "Tập 3" })],
      [expect.objectContaining({ movieSlug: "movie-local", episodeName: "Tập 1" })],
    );
    expect(setContinueWatchingSpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ movieSlug: "movie-local", episodeName: "Tập 3" }),
      ]),
    );
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("lets a newer cloud checkpoint for the same episode replace stale local upserts in authoritative mode", async () => {
    const staleLocalItem: ContinueWatchingItem = {
      movieSlug: "movie-local",
      movieName: "Movie Local",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      currentTime: 120,
      resumeTime: 120,
      duration: 1800,
      updatedAt: Date.parse("2026-04-28T09:59:00.000Z"),
    };
    state.cloudItems = [
      {
        movie_slug: "movie-local",
        movie_name: "Movie Local",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 1",
        episode_slug: "tap-1",
        current_time_seconds: 500,
        resume_time_seconds: 500,
        duration_seconds: 1800,
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "movie-local__Tập 1",
        item: staleLocalItem,
      },
    ]);
    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(upsertSpy).not.toHaveBeenCalled();
    expect(mergeContinueWatchingSpy).not.toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({ movieSlug: "movie-local", episodeName: "Tập 1" }),
    ]);
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("hydrates a newer near-end cloud episode instead of keeping a stale local episode", async () => {
    state.localItems = [
      {
        movieSlug: "movie-local",
        movieName: "Movie Local",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 300,
        resumeTime: 300,
        duration: 1200,
        updatedAt: Date.parse("2026-04-28T09:00:00.000Z"),
      },
    ];
    state.cloudItems = [
      {
        movie_slug: "movie-local",
        movie_name: "Movie Local",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 5",
        episode_slug: "tap-5",
        episode_key: "tap-5",
        current_time_seconds: 1190,
        resume_time_seconds: 1190,
        duration_seconds: 1200,
        completed_at: "2026-04-28T10:00:00.000Z",
        last_checkpoint_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "movie-local",
        episodeName: "Tập 5",
        currentTime: 1190,
        resumeTime: 1190,
        duration: 1200,
        completedAt: Date.parse("2026-04-28T10:00:00.000Z"),
      }),
    ]);
  });

  it("lets a higher cloud checkpoint from another session replace an active local checkpoint", async () => {
    const activeLocalItem: ContinueWatchingItem = {
      movieSlug: "movie-local",
      movieName: "Movie Local",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 120,
      resumeTime: 120,
      duration: 1800,
      sessionId: "desktop-session",
      updatedAt: Date.parse("2026-04-28T09:59:00.000Z"),
    };
    state.localItems = [activeLocalItem];
    await cloudUpsertWatchHistory(activeLocalItem);

    setContinueWatchingSpy.mockClear();
    mergeContinueWatchingSpy.mockClear();
    state.cloudItems = [
      {
        movie_slug: "movie-local",
        movie_name: "Movie Local",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 3",
        episode_slug: "tap-3",
        episode_key: "tap-3",
        current_time_seconds: 780,
        resume_time_seconds: 780,
        duration_seconds: 1800,
        session_id: "android-session",
        last_checkpoint_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(mergeContinueWatchingSpy).not.toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "movie-local",
        episodeName: "Tập 3",
        currentTime: 780,
        resumeTime: 780,
      }),
    ]);
  });

  it("keeps a newer local checkpoint for the same episode during authoritative cloud hydration", async () => {
    state.localItems = [
      {
        movieSlug: "movie-local",
        movieName: "Movie Local",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 780,
        resumeTime: 780,
        duration: 1800,
        sessionId: "android-session",
        updatedAt: Date.parse("2026-04-28T10:00:00.000Z"),
      },
    ];
    state.cloudItems = [
      {
        movie_slug: "movie-local",
        movie_name: "Movie Local",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 3",
        episode_slug: "tap-3",
        episode_key: "tap-3",
        current_time_seconds: 120,
        resume_time_seconds: 120,
        duration_seconds: 1800,
        session_id: "desktop-session",
        last_checkpoint_at: "2026-04-28T10:01:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({
        movieSlug: "movie-local",
        episodeName: "Tập 3",
        currentTime: 780,
        resumeTime: 780,
        sessionId: "android-session",
      }),
    ]);
  });

  it("keeps an active local checkpoint when another session has a lower cloud checkpoint", async () => {
    const activeLocalItem: ContinueWatchingItem = {
      movieSlug: "movie-local",
      movieName: "Movie Local",
      posterUrl: "poster-local.jpg",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 780,
      resumeTime: 780,
      duration: 1800,
      sessionId: "desktop-session",
      updatedAt: Date.parse("2026-04-28T10:00:00.000Z"),
    };
    state.localItems = [activeLocalItem];
    await cloudUpsertWatchHistory(activeLocalItem);

    setContinueWatchingSpy.mockClear();
    mergeContinueWatchingSpy.mockClear();
    state.cloudItems = [
      {
        movie_slug: "movie-local",
        movie_name: "Movie Local",
        poster_url: "poster-cloud.jpg",
        episode_name: "Tập 3",
        episode_slug: "tap-3",
        episode_key: "tap-3",
        current_time_seconds: 120,
        resume_time_seconds: 120,
        duration_seconds: 1800,
        session_id: "android-session",
        last_checkpoint_at: "2026-04-28T10:01:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({ currentTime: 780, resumeTime: 780 }),
    ]);
  });

  it("does not replace a higher pending checkpoint with a lower pending checkpoint for the same episode", async () => {
    vi.useFakeTimers();
    try {
      await recordWatchProgress({
        movieSlug: "movie-local",
        movieName: "Movie Local",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 780,
        resumeTime: 780,
        duration: 1800,
        sessionId: "android-session",
        updatedAt: Date.parse("2026-04-28T10:00:00.000Z"),
      });
      await recordWatchProgress({
        movieSlug: "movie-local",
        movieName: "Movie Local",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 120,
        resumeTime: 120,
        duration: 1800,
        sessionId: "android-session",
        updatedAt: Date.parse("2026-04-28T10:01:00.000Z"),
      });

      expect(safeLocalStorageGet<Array<{ item: ContinueWatchingItem }>>(WATCH_HISTORY_PENDING_OPS_KEY, [])[0].item).toEqual(
        expect.objectContaining({
          currentTime: 780,
          resumeTime: 780,
        }),
      );
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });

  it("replaces a higher pending checkpoint when a new replay session restarts the episode", async () => {
    vi.useFakeTimers();
    try {
      await recordWatchProgress({
        movieSlug: "movie-local",
        movieName: "Movie Local",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 780,
        resumeTime: 780,
        duration: 1800,
        sessionId: "desktop-session",
        updatedAt: Date.parse("2026-04-28T10:00:00.000Z"),
      });
      await recordWatchProgress({
        movieSlug: "movie-local",
        movieName: "Movie Local",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 240,
        resumeTime: 240,
        duration: 1800,
        sessionId: "android-session",
        updatedAt: Date.parse("2026-04-28T10:05:00.000Z"),
      }, { allowProgressReset: true });

      expect(safeLocalStorageGet<Array<{ item: ContinueWatchingItem }>>(WATCH_HISTORY_PENDING_OPS_KEY, [])[0].item).toEqual(
        expect.objectContaining({
          currentTime: 240,
          resumeTime: 240,
          sessionId: "android-session",
        }),
      );
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });

  it("keeps a failed delete queued and does not rehydrate stale cloud data", async () => {
    state.cloudItems = [
      {
        movie_slug: "movie-1",
        movie_name: "Movie 1",
        poster_url: "poster.jpg",
        episode_name: "Tập 1",
        episode_slug: "tap-1",
        embed_url: "",
        m3u8_url: "",
        current_time_seconds: 120,
        resume_time_seconds: 120,
        duration_seconds: 1500,
        progress_source: "direct",
        subtitle_lang_used: "",
        quality_watched: "",
        device_name: "",
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];
    state.deleteShouldFail = true;

    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "delete-entry",
        key: "movie-1__Tập 1",
        movieSlug: "movie-1",
        episodeName: "Tập 1",
      },
    ]);

    await expect(syncWatchHistoryWithCloud()).rejects.toThrow(
      "Không thể đồng bộ toàn bộ lịch sử xem lên cloud: delete failed",
    );
    expect(setContinueWatchingSpy).not.toHaveBeenCalled();
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toHaveLength(1);
  });

  it("does not let a stale pending upsert revive a deleted cloud history tombstone", async () => {
    state.cloudItems = [
      {
        movie_slug: "movie-1",
        movie_name: "Movie 1",
        poster_url: "poster.jpg",
        episode_name: "Tập 1",
        episode_key: "Tập 1",
        current_time_seconds: 0,
        resume_time_seconds: 0,
        duration_seconds: 1500,
        deleted_at: "2026-04-28T10:05:00.000Z",
        updated_at: "2026-04-28T10:05:00.000Z",
        last_checkpoint_at: "2026-04-28T10:05:00.000Z",
      },
    ];
    safeLocalStorageSet(WATCH_HISTORY_PENDING_OPS_KEY, [
      {
        type: "upsert-entry",
        key: "movie-1__Tập 1",
        item: {
          movieSlug: "movie-1",
          movieName: "Movie 1",
          posterUrl: "poster.jpg",
          episodeName: "Tập 1",
          currentTime: 120,
          resumeTime: 120,
          duration: 1500,
          updatedAt: Date.parse("2026-04-28T10:00:00.000Z"),
        },
      },
    ]);

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(upsertSpy).not.toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([]);
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
  });

  it("removes watch history directly from cloud without creating local pending ops", async () => {
    state.localItems = [
      {
        movieSlug: "movie-1",
        movieName: "Movie 1",
        posterUrl: "poster.jpg",
        episodeName: "Tập 1",
        currentTime: 120,
        duration: 1500,
        updatedAt: 1000,
      },
      {
        movieSlug: "movie-1",
        movieName: "Movie 1",
        posterUrl: "poster.jpg",
        episodeName: "Tập 2",
        currentTime: 240,
        duration: 1500,
        updatedAt: 2000,
      },
    ];

    await cloudRemoveWatchHistory("movie-1", "Tập 1");

    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({ movieSlug: "movie-1", episodeName: "Tập 2" }),
    ]);
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
  });
});
