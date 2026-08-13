import { describe, expect, it } from "vitest";
import {
  applyWatchHistoryEvent,
  mergeWatchHistories,
  normalizeWatchProgress,
  readWatchHistorySnapshot,
  resolveWatchHistoryResume,
  watchHistoryIdentity,
  type WatchHistoryEvent,
  type WatchHistoryRecord,
} from "./watch-history-domain";

const base = (patch: Partial<WatchHistoryRecord> = {}): WatchHistoryRecord => ({
  movieSlug: "movie-a",
  episodeKey: "ep-1",
  episodeName: "Episode 1",
  currentTime: 120,
  resumeTime: 120,
  duration: 1200,
  updatedAt: 1_000,
  sessionId: "session-a",
  ...patch,
});

const event = (patch: Partial<WatchHistoryEvent> = {}): WatchHistoryEvent => ({
  movieSlug: "movie-a",
  episodeKey: "ep-1",
  episodeName: "Episode 1",
  currentTime: 120,
  duration: 1200,
  occurredAt: 1_000,
  sessionId: "session-a",
  ...patch,
});

class FakeStorage {
  private records: WatchHistoryRecord[];

  constructor(initial: WatchHistoryRecord[] = [], private writeError: Error | null = null) {
    this.records = initial;
  }

  read(): WatchHistoryRecord[] {
    return this.records;
  }

  write(next: WatchHistoryRecord[]): { ok: true } | { ok: false; error: Error } {
    if (this.writeError) return { ok: false, error: this.writeError };
    this.records = next;
    return { ok: true };
  }
}

function applyWithStorage(storage: FakeStorage, nextEvent: WatchHistoryEvent): { saved: boolean; records: WatchHistoryRecord[] } {
  const current = storage.read();
  const next = applyWatchHistoryEvent(current, nextEvent);
  const result = storage.write(next);
  return result.ok ? { saved: true, records: next } : { saved: false, records: current };
}

function createRng(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function generatedEvents(seed: number, count: number): WatchHistoryEvent[] {
  const random = createRng(seed);
  return Array.from({ length: count }, (_, index) => {
    const movieSlug = `movie-${Math.floor(random() * 4)}`;
    const episodeKey = `ep-${Math.floor(random() * 5)}`;
    const duration = Math.floor(random() * 2400);
    const noisyPosition = (random() - 0.1) * 2800;
    return event({
      movieSlug,
      episodeKey,
      episodeName: episodeKey,
      currentTime: index % 17 === 0 ? Number.NaN : index % 19 === 0 ? Infinity : noisyPosition,
      duration,
      occurredAt: 10_000 + index * 10 + Math.floor(random() * 4),
      sessionId: `session-${Math.floor(random() * 3)}`,
    });
  });
}

describe("watch-history domain identity", () => {
  it("uses movieSlug and episodeKey as the durable identity", () => {
    expect(watchHistoryIdentity(base({ movieSlug: "movie-a", episodeKey: "ep-1" }))).toBe("movie-a::ep-1");
    expect(watchHistoryIdentity(base({ movieSlug: "movie-b", episodeKey: "ep-1" }))).toBe("movie-b::ep-1");
    expect(watchHistoryIdentity(base({ movieSlug: "movie-a", episodeKey: "ep-2" }))).toBe("movie-a::ep-2");
  });

  it("keeps separate progress for same movie across multiple episodes", () => {
    const history = applyWatchHistoryEvent(
      [base({ episodeKey: "ep-1", currentTime: 300, resumeTime: 300 })],
      event({ episodeKey: "ep-2", currentTime: 45, occurredAt: 2_000 })
    );

    expect(history).toHaveLength(2);
    expect(history.find((item) => item.episodeKey === "ep-1")?.resumeTime).toBe(300);
    expect(history.find((item) => item.episodeKey === "ep-2")?.resumeTime).toBe(45);
  });

  it("does not overwrite selected episode with a late progress event from previous episode", () => {
    const history = [
      base({ episodeKey: "ep-1", currentTime: 300, resumeTime: 300, updatedAt: 3_000 }),
      base({ episodeKey: "ep-2", currentTime: 30, resumeTime: 30, updatedAt: 4_000 }),
    ];

    const next = applyWatchHistoryEvent(history, event({ episodeKey: "ep-1", currentTime: 320, occurredAt: 4_500 }));

    expect(next.find((item) => item.episodeKey === "ep-2")?.resumeTime).toBe(30);
    expect(next.find((item) => item.episodeKey === "ep-1")?.resumeTime).toBe(320);
  });

  it("does not collide across movies that share the same episodeKey", () => {
    const next = applyWatchHistoryEvent(
      [base({ movieSlug: "movie-a", episodeKey: "ep-1", currentTime: 88, resumeTime: 88 })],
      event({ movieSlug: "movie-b", episodeKey: "ep-1", currentTime: 220, occurredAt: 2_000 })
    );

    expect(next.map(watchHistoryIdentity).sort()).toEqual(["movie-a::ep-1", "movie-b::ep-1"]);
  });

  it("uses canonicalMovieKey before source-specific movieSlug when available", () => {
    const next = applyWatchHistoryEvent(
      [base({
        movieSlug: "phimapi-thien-huong",
        canonicalMovieKey: "tmdb:1234",
        episodeKey: "tap-1",
        currentTime: 120,
        resumeTime: 120,
      })],
      event({
        movieSlug: "phimapi-thien-huong",
        canonicalMovieKey: "tmdb:1234",
        episodeKey: "tap-1",
        currentTime: 240,
        occurredAt: 2_000,
      })
    );

    expect(next).toHaveLength(1);
    expect(watchHistoryIdentity(next[0])).toBe("tmdb:1234::tap-1");
    expect(next[0]).toEqual(expect.objectContaining({
      movieSlug: "phimapi-thien-huong",
      resumeTime: 240,
    }));
  });
});

describe("watch-history progress normalization and resume", () => {
  it("normalizes invalid progress and keeps progress percent bounded", () => {
    const cases = [
      normalizeWatchProgress({ currentTime: -5, duration: 0, occurredAt: 100 }),
      normalizeWatchProgress({ currentTime: Number.NaN, duration: 120, occurredAt: 100 }),
      normalizeWatchProgress({ currentTime: Infinity, duration: 120, occurredAt: 100 }),
      normalizeWatchProgress({ currentTime: 500, duration: 120, occurredAt: 100 }),
    ];

    expect(cases.every((item) => item.currentTime >= 0 && item.resumeTime >= 0)).toBe(true);
    expect(cases.every((item) => item.progressPercent >= 0 && item.progressPercent <= 100)).toBe(true);
    expect(cases[3]).toEqual(expect.objectContaining({ currentTime: 120, resumeTime: 120, progressPercent: 100 }));
  });

  it("marks near-end checkpoints as completed using the explicit near-end policy", () => {
    const nearEnd = applyWatchHistoryEvent([], event({ currentTime: 1188, duration: 1200, occurredAt: 10_000 }));

    expect(nearEnd[0]).toEqual(expect.objectContaining({
      resumeTime: 1188,
      completedAt: 10_000,
    }));
  });

  it("does not save garbage progress without a durable identity", () => {
    const next = applyWatchHistoryEvent([base()], event({ movieSlug: "", episodeKey: "", currentTime: 99 }));

    expect(next).toEqual([base()]);
  });

  it("resumes the newest valid episode and falls back safely for empty or corrupt history", () => {
    expect(resolveWatchHistoryResume([])).toEqual({ status: "empty", record: null, resumeTime: 0 });
    expect(resolveWatchHistoryResume([base({ currentTime: Number.NaN, resumeTime: Number.NaN })])).toEqual({
      status: "empty",
      record: null,
      resumeTime: 0,
    });

    const resolved = resolveWatchHistoryResume([
      base({ episodeKey: "older", resumeTime: 500, currentTime: 500, updatedAt: 1_000 }),
      base({ episodeKey: "newer", resumeTime: 120, currentTime: 120, updatedAt: 2_000 }),
    ]);

    expect(resolved.status).toBe("ready");
    expect(resolved.record?.episodeKey).toBe("newer");
  });
});

describe("watch-history sync conflict policy", () => {
  it("does not replace cloud-authoritative progress with stale local cache", () => {
    const merged = mergeWatchHistories({
      local: [base({ currentTime: 60, resumeTime: 60, updatedAt: 1_000 })],
      cloud: [base({ currentTime: 300, resumeTime: 300, updatedAt: 2_000 })],
      policy: "cloud-authoritative",
    });

    expect(merged.records).toHaveLength(1);
    expect(merged.records[0].resumeTime).toBe(300);
  });

  it("keeps newer local progress in local-first mode when cloud is stale", () => {
    const merged = mergeWatchHistories({
      local: [base({ currentTime: 300, resumeTime: 300, updatedAt: 2_000 })],
      cloud: [base({ currentTime: 60, resumeTime: 60, updatedAt: 1_000 })],
      policy: "local-first",
    });

    expect(merged.records[0].resumeTime).toBe(300);
  });

  it("uses a deterministic tie-breaker for equal timestamps", () => {
    const merged = mergeWatchHistories({
      local: [base({ currentTime: 180, resumeTime: 180, updatedAt: 2_000 })],
      cloud: [base({ currentTime: 220, resumeTime: 220, updatedAt: 2_000 })],
      policy: "cloud-authoritative",
    });

    expect(merged.records[0].resumeTime).toBe(220);
  });

  it("preserves unrelated records and keeps local records pending on partial cloud failure", () => {
    const merged = mergeWatchHistories({
      local: [
        base({ episodeKey: "ep-1", updatedAt: 2_000 }),
        base({ episodeKey: "ep-2", updatedAt: 2_000 }),
      ],
      cloud: [base({ episodeKey: "ep-1", updatedAt: 3_000 })],
      failedLocalIds: new Set(["movie-a::ep-2"]),
      policy: "cloud-authoritative",
    });

    expect(merged.records.map(watchHistoryIdentity).sort()).toEqual(["movie-a::ep-1", "movie-a::ep-2"]);
    expect(merged.pending.map(watchHistoryIdentity)).toEqual(["movie-a::ep-2"]);
  });
});

describe("watch-history auth/offline and persistence boundaries", () => {
  it("queues offline writes without reporting a cloud success", () => {
    const storage = new FakeStorage();
    const result = applyWithStorage(storage, event({ currentTime: 180, occurredAt: 5_000 }));

    expect(result.saved).toBe(true);
    expect(result.records[0]).toEqual(expect.objectContaining({ pendingSync: true, resumeTime: 180 }));
  });

  it("does not leak records across users when histories are merged separately", () => {
    const userA = applyWatchHistoryEvent([], event({ movieSlug: "movie-a", currentTime: 50, userId: "user-a" }));
    const userB = applyWatchHistoryEvent([], event({ movieSlug: "movie-b", currentTime: 70, userId: "user-b" }));

    expect(userA).toHaveLength(1);
    expect(userB).toHaveLength(1);
    expect(userA[0].userId).toBe("user-a");
    expect(userB[0].userId).toBe("user-b");
  });

  it("does not report an in-memory success when persistence write fails", () => {
    const storage = new FakeStorage([base({ resumeTime: 40, currentTime: 40 })], new Error("disk full"));
    const result = applyWithStorage(storage, event({ currentTime: 180, occurredAt: 5_000 }));

    expect(result.saved).toBe(false);
    expect(result.records[0].resumeTime).toBe(40);
  });

  it("falls back safely when persisted storage cannot be read", () => {
    const snapshot = readWatchHistorySnapshot(() => {
      throw new Error("storage unavailable");
    });

    expect(snapshot).toEqual({ records: [], recovered: true });
  });

  it("ignores corrupted persisted records and keeps valid migrated progress", () => {
    const snapshot = readWatchHistorySnapshot(() => [
      null,
      { movieSlug: "", episodeKey: "", currentTime: Infinity },
      { movieSlug: "movie-a", episodeSlug: "tap-7", episodeName: "Episode 7", currentTime: 77, duration: 700, updatedAt: 7_000 },
    ]);

    expect(snapshot.recovered).toBe(true);
    expect(snapshot.records).toHaveLength(1);
    expect(snapshot.records[0]).toEqual(expect.objectContaining({
      movieSlug: "movie-a",
      episodeKey: "tap-7",
      resumeTime: 77,
    }));
  });
});

describe("watch-history property invariants", () => {
  it("never loses identity or creates out-of-range progress for valid event sequences", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const history = generatedEvents(seed, 80).reduce(
        (current, nextEvent) => applyWatchHistoryEvent(current, nextEvent),
        [] as WatchHistoryRecord[]
      );
      const identities = new Set(history.map(watchHistoryIdentity));

      expect(identities.size).toBe(history.length);
      expect(history.every((item) => item.movieSlug && item.episodeKey)).toBe(true);
      expect(history.every((item) => item.currentTime >= 0 && item.resumeTime >= 0)).toBe(true);
      expect(history.every((item) => (item.progressPercent ?? 0) >= 0 && (item.progressPercent ?? 0) <= 100)).toBe(true);
    }
  });

  it("never lets an older record beat a newer timestamp for the same identity", () => {
    for (let seed = 50; seed <= 90; seed += 1) {
      const sequence = generatedEvents(seed, 60).map((item, index) => ({
        ...item,
        movieSlug: "movie-stable",
        episodeKey: "ep-stable",
        episodeName: "ep-stable",
        occurredAt: 1_000 + index * 10,
      }));
      const history = sequence.reduce(
        (current, nextEvent) => applyWatchHistoryEvent(current, nextEvent),
        [] as WatchHistoryRecord[]
      );

      expect(history).toHaveLength(1);
      expect(history[0].updatedAt).toBe(sequence[sequence.length - 1]?.occurredAt);
    }
  });

  it("keeps the final valid state for rapid progress events on the same episode", () => {
    const history = Array.from({ length: 120 }, (_, index) => event({
      movieSlug: "movie-rapid",
      episodeKey: "ep-rapid",
      episodeName: "Episode Rapid",
      currentTime: index,
      duration: 1000,
      occurredAt: 20_000 + index,
      sessionId: "session-rapid",
    })).reduce(
      (current, nextEvent) => applyWatchHistoryEvent(current, nextEvent),
      [] as WatchHistoryRecord[]
    );

    expect(history).toHaveLength(1);
    expect(history[0]).toEqual(expect.objectContaining({
      movieSlug: "movie-rapid",
      episodeKey: "ep-rapid",
      resumeTime: 119,
      updatedAt: 20_119,
    }));
  });
});
