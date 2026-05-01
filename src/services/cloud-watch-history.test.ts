import { beforeEach, describe, expect, it, vi } from "vitest";
import { safeLocalStorageGet } from "../runtime/storage/local-store";

import type { ContinueWatchingItem } from "./library";

const WATCH_HISTORY_PENDING_OPS_KEY = "cyphim_watch_history_pending_ops_v1";

const {
  authGetUserSpy,
  fromSpy,
  upsertSpy,
  setContinueWatchingSpy,
  mergeContinueWatchingSpy,
  state,
} = vi.hoisted(() => {
  const state = {
    cloudItems: [] as Array<Record<string, unknown>>,
    deleteShouldFail: false,
    upsertShouldFail: false,
    localItems: [] as ContinueWatchingItem[],
  };

  const authGetUserSpy = vi.fn(async () => ({ data: { user: { id: "user-1" } } }));
  const upsertSpy = vi.fn(async (payload?: unknown) => {
    void payload;
    return { error: state.upsertShouldFail ? { message: "upsert failed" } : null };
  });
  const setContinueWatchingSpy = vi.fn();
  const mergeContinueWatchingSpy = vi.fn((localItems: ContinueWatchingItem[], cloudItems: ContinueWatchingItem[]) => [...localItems, ...cloudItems]);

  const fromSpy = vi.fn((table: string) => {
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
        if (field === "episode_name") {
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
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(async () => ({ data: state.cloudItems, error: null })),
          })),
        })),
      })),
      delete: vi.fn(() => deleteChain),
    };
  });

  return {
    authGetUserSpy,
    fromSpy,
    upsertSpy,
    setContinueWatchingSpy,
    mergeContinueWatchingSpy,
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

vi.mock("./library", () => ({
  getContinueWatching: () => state.localItems,
  findContinueWatchingItem: vi.fn(() => null),
  setContinueWatching: setContinueWatchingSpy,
  mergeContinueWatching: mergeContinueWatchingSpy,
  getFavorites: () => [],
  setFavorites: vi.fn(),
  mergeFavorites: vi.fn(() => []),
}));

import { cloudRemoveWatchHistory, cloudUpsertWatchHistory, syncWatchHistoryWithCloud } from "./cloud";

describe("cloud watch history sync", () => {
  beforeEach(() => {
    localStorage.clear();
    authGetUserSpy.mockClear();
    fromSpy.mockClear();
    upsertSpy.mockClear();
    setContinueWatchingSpy.mockClear();
    mergeContinueWatchingSpy.mockClear();
    state.cloudItems = [];
    state.deleteShouldFail = false;
    state.upsertShouldFail = false;
    state.localItems = [];
  });

  it("flushes a queued upsert before hydrating the cloud snapshot", async () => {
    const item: ContinueWatchingItem = {
      movieSlug: "nguoi-phan-xu",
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

    await cloudUpsertWatchHistory(item);
    await syncWatchHistoryWithCloud();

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
    expect(upsertPayload.thumb_url).toBe("thumb-local.jpg");
    expect(upsertPayload.origin_name).toBe("The Arbitrator");
    expect(upsertPayload.year).toBe(2017);
    expect(upsertPayload.current_episode).toBe("Tập 47");
    expect(upsertPayload.episode_current).toBe("47/47");
    expect(upsertPayload.media_url).toBe("asset://episode.mp4");
    expect(upsertPayload.mpegts_url).toBe("asset://episode.ts");
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toEqual([]);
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

    await cloudUpsertWatchHistory(localItem);

    await expect(syncWatchHistoryWithCloud()).rejects.toThrow(
      "Không thể đồng bộ toàn bộ lịch sử xem lên cloud.",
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

  it("uses the cloud snapshot as authoritative when requested", async () => {
    state.localItems = [
      {
        movieSlug: "movie-local",
        movieName: "Movie Local",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 1",
        currentTime: 120,
        resumeTime: 120,
        duration: 1800,
        updatedAt: 1000,
      },
    ];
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
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    await syncWatchHistoryWithCloud({ mode: "cloud-authoritative" });

    expect(mergeContinueWatchingSpy).not.toHaveBeenCalled();
    expect(setContinueWatchingSpy).toHaveBeenCalledWith([
      expect.objectContaining({ movieSlug: "movie-cloud" }),
    ]);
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

    await cloudRemoveWatchHistory("movie-1", "Tập 1");

    await expect(syncWatchHistoryWithCloud()).rejects.toThrow(
      "Không thể đồng bộ toàn bộ lịch sử xem lên cloud.",
    );
    expect(setContinueWatchingSpy).not.toHaveBeenCalled();
    expect(safeLocalStorageGet(WATCH_HISTORY_PENDING_OPS_KEY, [])).toHaveLength(1);
  });
});
