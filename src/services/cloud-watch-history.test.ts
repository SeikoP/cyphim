import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ContinueWatchingItem } from "./library";

const {
  authGetUserSpy,
  fromSpy,
  upsertSpy,
  setContinueWatchingSpy,
  state,
} = vi.hoisted(() => {
  const state = {
    localItems: [] as ContinueWatchingItem[],
    mergedItems: [] as ContinueWatchingItem[],
    cloudItems: [] as Array<Record<string, unknown>>,
  };

  const authGetUserSpy = vi.fn(async () => ({ data: { user: { id: "user-1" } } }));
  const upsertSpy = vi.fn(async (_payload?: unknown) => ({ error: null }));
  const setContinueWatchingSpy = vi.fn();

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
      eq: vi.fn(() => deleteChain),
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
  setContinueWatching: setContinueWatchingSpy,
  mergeContinueWatching: () => state.mergedItems,
  getFavorites: () => [],
  setFavorites: vi.fn(),
  mergeFavorites: () => [],
}));

import { syncWatchHistoryWithCloud } from "./cloud";

describe("cloud watch history sync", () => {
  beforeEach(() => {
    authGetUserSpy.mockClear();
    fromSpy.mockClear();
    upsertSpy.mockClear();
    setContinueWatchingSpy.mockClear();
    state.localItems = [];
    state.mergedItems = [];
    state.cloudItems = [];
  });

  it("pushes the merged item back to cloud when the cloud record is poorer", async () => {
    state.localItems = [
      {
        movieSlug: "nguoi-phan-xu",
        movieName: "Người Phán Xử",
        posterUrl: "poster-local.jpg",
        episodeName: "Tập 1A",
        episodeSlug: "tap-1a",
        embedUrl: "https://embed.local/ep1",
        m3u8Url: "https://stream.local/ep1.m3u8",
        subtitleLangUsed: "vi",
        qualityWatched: "1080p",
        deviceName: "Desktop",
        currentTime: 612,
        resumeTime: 613,
        duration: 1560,
        progressSource: "direct",
        updatedAt: 1000,
      },
    ];

    state.cloudItems = [
      {
        movie_slug: "nguoi-phan-xu",
        movie_name: "Người Phán Xử",
        poster_url: "",
        episode_name: "Tập 1A",
        episode_slug: "",
        embed_url: "",
        m3u8_url: "",
        current_time_seconds: 613,
        resume_time_seconds: 613,
        duration_seconds: 1200,
        progress_source: "",
        subtitle_lang_used: "",
        quality_watched: "",
        device_name: "",
        updated_at: "2026-04-28T10:00:00.000Z",
      },
    ];

    state.mergedItems = [
      {
        ...state.localItems[0],
        updatedAt: new Date("2026-04-28T10:00:00.000Z").getTime(),
      },
    ];

    await syncWatchHistoryWithCloud();

    expect(setContinueWatchingSpy).toHaveBeenCalledWith(state.mergedItems);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    const upsertPayload = upsertSpy.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
    expect(upsertPayload).toBeTruthy();
    const payload = upsertPayload!;
    expect(payload.episode_slug).toBe("tap-1a");
    expect(payload.embed_url).toBe("https://embed.local/ep1");
    expect(payload.m3u8_url).toBe("https://stream.local/ep1.m3u8");
    expect(payload.subtitle_lang_used).toBe("vi");
    expect(payload.quality_watched).toBe("1080p");
    expect(payload.device_name).toBe("Desktop");
    expect(payload.duration_seconds).toBe(1560);
  });
});
