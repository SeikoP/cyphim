import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createWatchProgressCheckpointState,
  persistWatchProgressCheckpoint,
  resetWatchProgressCheckpointState,
} from "./watch-progress";
import type { ContinueWatchingItem } from "./library";

const { upsertContinueWatchingMock, recordWatchProgressMock } = vi.hoisted(() => ({
  upsertContinueWatchingMock: vi.fn(),
  recordWatchProgressMock: vi.fn(),
}));

vi.mock("./library", () => ({
  upsertContinueWatching: upsertContinueWatchingMock,
}));

vi.mock("./cloud", () => ({
  clearActiveWatchProgressSession: vi.fn(),
  createWatchProgressSessionId: vi.fn(() => "session-test"),
  recordWatchProgress: recordWatchProgressMock,
}));

function createItem(currentTime: number): ContinueWatchingItem {
  return {
    movieSlug: "phim-a",
    movieName: "Phim A",
    posterUrl: "",
    episodeName: "Tập 3",
    episodeSlug: "tap-3",
    currentTime,
    resumeTime: currentTime,
    duration: 1800,
    sessionId: "session-test",
    updatedAt: 1,
  };
}

describe("watch progress checkpoint persistence", () => {
  beforeEach(() => {
    upsertContinueWatchingMock.mockReset();
    recordWatchProgressMock.mockReset();
    recordWatchProgressMock.mockResolvedValue(undefined);
  });

  it("uses one local/cloud throttle for platform checkpoints", async () => {
    const state = createWatchProgressCheckpointState();

    await persistWatchProgressCheckpoint(createItem(10), state, { now: 1000, sessionId: "session-test" });
    await persistWatchProgressCheckpoint(createItem(12), state, { now: 2000, sessionId: "session-test" });
    await persistWatchProgressCheckpoint(createItem(16), state, { now: 3000, sessionId: "session-test" });
    await persistWatchProgressCheckpoint(createItem(31), state, { now: 4000, sessionId: "session-test" });

    expect(upsertContinueWatchingMock).toHaveBeenCalledTimes(3);
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(2);
  });

  it("waits for forced final cloud writes before resolving", async () => {
    const state = createWatchProgressCheckpointState();
    let resolveCloudWrite: () => void = () => {};
    recordWatchProgressMock.mockImplementationOnce(() => new Promise<void>((resolve) => {
      resolveCloudWrite = resolve;
    }));

    let resolved = false;
    const promise = persistWatchProgressCheckpoint(createItem(780), state, {
      force: true,
      forceCloud: true,
      forceKeep: true,
      now: 1000,
      sessionId: "session-test",
    }).then((result) => {
      expect(result.cloudSynced).toBe(true);
      resolved = true;
    });

    await Promise.resolve();
    expect(recordWatchProgressMock).toHaveBeenCalledWith(
      expect.objectContaining({ currentTime: 780, episodeSlug: "tap-3" }),
      { forceCloud: true, forceKeep: true, sessionId: "session-test" },
    );
    expect(resolved).toBe(false);

    resolveCloudWrite();
    await promise;
    expect(resolved).toBe(true);
  });

  it("does not suppress a forced cloud flush while a previous cloud write is still in flight", async () => {
    const state = createWatchProgressCheckpointState();
    let resolveFirstCloudWrite: () => void = () => {};
    recordWatchProgressMock.mockImplementationOnce(() => new Promise<void>((resolve) => {
      resolveFirstCloudWrite = resolve;
    }));

    const firstWrite = persistWatchProgressCheckpoint(createItem(42), state, {
      now: 1000,
      sessionId: "session-test",
    });
    await Promise.resolve();

    const pauseWrite = persistWatchProgressCheckpoint(createItem(45), state, {
      force: true,
      forceCloud: true,
      forceKeep: true,
      now: 1200,
      sessionId: "session-test",
    });

    expect(recordWatchProgressMock).toHaveBeenCalledTimes(2);
    expect(recordWatchProgressMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTime: 45,
        resumeTime: 45,
      }),
      { forceCloud: true, forceKeep: true, sessionId: "session-test" },
    );

    resolveFirstCloudWrite();
    await Promise.all([firstWrite, pauseWrite]);
  });

  it("resets checkpoint throttle state between player sessions", async () => {
    const state = createWatchProgressCheckpointState();

    await persistWatchProgressCheckpoint(createItem(10), state, { now: 1000, sessionId: "session-test" });
    resetWatchProgressCheckpointState(state);
    await persistWatchProgressCheckpoint(createItem(1), state, { now: 1100, sessionId: "session-test" });

    expect(upsertContinueWatchingMock).toHaveBeenCalledTimes(2);
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the highest resume checkpoint when a later platform event reports a lower position", async () => {
    const state = createWatchProgressCheckpointState();

    await persistWatchProgressCheckpoint(createItem(780), state, { force: true, forceCloud: true, now: 1000, sessionId: "session-test" });
    await persistWatchProgressCheckpoint(createItem(120), state, { force: true, forceCloud: true, now: 2000, sessionId: "session-test" });

    expect(recordWatchProgressMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTime: 780,
        resumeTime: 780,
      }),
      { forceCloud: true, forceKeep: undefined, sessionId: "session-test" },
    );
  });

  it("allows a lower checkpoint after a new replay session resets progress", async () => {
    const state = createWatchProgressCheckpointState();

    await persistWatchProgressCheckpoint(createItem(780), state, {
      force: true,
      forceCloud: true,
      now: 1000,
      sessionId: "session-test",
    });
    resetWatchProgressCheckpointState(state);
    await persistWatchProgressCheckpoint(createItem(240), state, {
      force: true,
      forceCloud: true,
      now: 2000,
      sessionId: "session-replay",
      allowProgressReset: true,
    });

    expect(recordWatchProgressMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTime: 240,
        resumeTime: 240,
        sessionId: "session-replay",
      }),
      { forceCloud: true, forceKeep: undefined, sessionId: "session-replay", allowProgressReset: true },
    );
    expect(upsertContinueWatchingMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTime: 240,
        resumeTime: 240,
      }),
      { forceKeep: undefined, allowProgressReset: true },
    );
  });

  it("stamps replay reset checkpoints with the active writer session id", async () => {
    const state = createWatchProgressCheckpointState();
    const staleSessionItem = createItem(240);

    await persistWatchProgressCheckpoint(staleSessionItem, state, {
      force: true,
      forceCloud: true,
      now: 1000,
      sessionId: "session-replay",
      allowProgressReset: true,
    });

    expect(recordWatchProgressMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 240,
        resumeTime: 240,
        sessionId: "session-replay",
      }),
      { forceCloud: true, forceKeep: undefined, sessionId: "session-replay", allowProgressReset: true },
    );
    expect(upsertContinueWatchingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: "session-replay",
      }),
      { forceKeep: undefined, allowProgressReset: true },
    );
  });

  it("does not mark a cloud checkpoint as synced when the cloud write fails", async () => {
    const state = createWatchProgressCheckpointState();
    recordWatchProgressMock.mockRejectedValueOnce(new Error("offline"));

    const failedResult = await persistWatchProgressCheckpoint(createItem(780), state, {
      force: true,
      forceCloud: true,
      now: 1000,
      sessionId: "session-test",
    });
    const retryResult = await persistWatchProgressCheckpoint(createItem(780), state, {
      now: 1100,
      sessionId: "session-test",
    });

    expect(failedResult).toEqual(expect.objectContaining({
      attemptedCloud: true,
      cloudSynced: false,
      savedLocal: true,
    }));
    expect(retryResult).toEqual(expect.objectContaining({
      attemptedCloud: true,
      cloudSynced: true,
    }));
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(2);
  });
});
