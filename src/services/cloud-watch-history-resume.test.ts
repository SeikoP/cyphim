import { beforeEach, describe, expect, it, vi } from "vitest";

const { fromSpy, state } = vi.hoisted(() => {
  const state = {
    rows: [] as Array<Record<string, unknown>>,
    selectError: null as { message: string } | null,
  };

  const fromSpy = vi.fn((table: string) => {
    if (table !== "watch_history") {
      throw new Error(`Unexpected table ${table}`);
    }

    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(async (count: number) => ({
        data: state.selectError ? null : state.rows.slice(0, count),
        error: state.selectError,
      })),
    };

    return chain;
  });

  return { fromSpy, state };
});

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: "user-1" } } })),
    },
    from: fromSpy,
    channel: vi.fn(() => ({
      on: vi.fn(() => ({
        subscribe: vi.fn(),
      })),
    })),
    removeChannel: vi.fn(),
  },
}));

vi.mock("../runtime/recovery/operation-recovery", () => ({
  registerOperationFailure: vi.fn(),
  registerOperationRecovery: vi.fn(),
}));

vi.mock("./phimapi/detail", () => ({
  getMovieDetail: vi.fn(),
}));

import { cloudGetLatestWatchHistoryEntry } from "./cloud";

describe("cloud watch history resume", () => {
  beforeEach(() => {
    fromSpy.mockClear();
    state.rows = [];
    state.selectError = null;
  });

  it("does not resume an older active row when a newer cloud tombstone exists", async () => {
    state.rows = [
      {
        user_id: "user-1",
        movie_slug: "movie-a",
        movie_name: "Movie A",
        episode_name: "Episode 1",
        episode_slug: "tap-1",
        episode_key: "tap-1",
        poster_url: "",
        current_time_seconds: 0,
        resume_time_seconds: 0,
        duration_seconds: 0,
        deleted_at: "2026-05-14T09:10:00.000Z",
        updated_at: "2026-05-14T09:10:00.000Z",
        last_checkpoint_at: "2026-05-14T09:10:00.000Z",
      },
      {
        user_id: "user-1",
        movie_slug: "movie-a",
        movie_name: "Movie A",
        episode_name: "Episode 1",
        episode_slug: "tap-1",
        episode_key: "tap-1",
        poster_url: "",
        current_time_seconds: 420,
        resume_time_seconds: 420,
        duration_seconds: 1200,
        deleted_at: null,
        updated_at: "2026-05-14T09:00:00.000Z",
        last_checkpoint_at: "2026-05-14T09:00:00.000Z",
      },
    ];

    await expect(
      cloudGetLatestWatchHistoryEntry("movie-a", "Episode 1", "tap-1", { userId: "user-1" })
    ).resolves.toBeNull();
  });
});
