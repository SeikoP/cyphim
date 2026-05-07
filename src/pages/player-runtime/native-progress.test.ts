import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNativeProgressTrackingState,
  persistNativePlaybackProgress,
  resetNativeProgressTrackingState,
  type NativeWatchSession,
} from "./native-progress";

const { persistWatchProgressCheckpointMock, clearWatchProgressWriterSessionMock } = vi.hoisted(() => ({
  persistWatchProgressCheckpointMock: vi.fn(),
  clearWatchProgressWriterSessionMock: vi.fn(),
}));

vi.mock("../../services/watch-progress", async () => {
  const actual = await vi.importActual<typeof import("../../services/watch-progress")>("../../services/watch-progress");
  return {
    ...actual,
    clearWatchProgressWriterSession: clearWatchProgressWriterSessionMock,
    persistWatchProgressCheckpoint: persistWatchProgressCheckpointMock,
  };
});

function createSession(patch: Partial<NativeWatchSession> = {}): NativeWatchSession {
  return {
    movieSlug: "phim-a",
    movieName: "Phim A",
    posterUrl: "poster.jpg",
    episodeName: "Tập 4",
    episodeSlug: "tap-4",
    m3u8Url: "https://stream.example/tap-4.m3u8",
    sourcePreference: "direct",
    progressSource: "native",
    sessionId: "native-session",
    ...patch,
  };
}

describe("native player progress tracking", () => {
  beforeEach(() => {
    persistWatchProgressCheckpointMock.mockReset();
    persistWatchProgressCheckpointMock.mockResolvedValue({
      savedLocal: true,
      attemptedCloud: true,
      cloudSynced: true,
    });
    clearWatchProgressWriterSessionMock.mockReset();
  });

  it("force flushes final close checkpoints to cloud", async () => {
    const state = createNativeProgressTrackingState();
    const session = createSession();

    await persistNativePlaybackProgress({ position: 780, duration: 1800, ended: false, reason: "close" }, state, session);

    expect(persistWatchProgressCheckpointMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 780,
        resumeTime: 780,
        duration: 1800,
      }),
      state.checkpointState,
      { force: true, forceCloud: true, forceKeep: true, sessionId: "native-session", allowProgressReset: false },
    );
  });

  it("keeps the last positive duration when a later checkpoint reports zero", async () => {
    const state = createNativeProgressTrackingState();
    const session = createSession();

    await persistNativePlaybackProgress({ position: 42, duration: 1200, ended: false, reason: "progress" }, state, session);
    await persistNativePlaybackProgress({ position: 45, duration: 0, ended: false, reason: "close" }, state, session);

    expect(persistWatchProgressCheckpointMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTime: 45,
        resumeTime: 45,
        duration: 1200,
      }),
      state.checkpointState,
      expect.objectContaining({ forceCloud: true }),
    );
  });

  it("uses the highest known position when a final event reports zero progress", async () => {
    const state = createNativeProgressTrackingState();
    const session = createSession();

    await persistNativePlaybackProgress({ position: 240, duration: 1200, ended: false, reason: "progress" }, state, session);
    await persistNativePlaybackProgress({ position: 0, duration: 0, ended: false, reason: "close" }, state, session);

    expect(persistWatchProgressCheckpointMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTime: 240,
        resumeTime: 240,
        duration: 1200,
      }),
      state.checkpointState,
      expect.objectContaining({ forceCloud: true }),
    );
  });

  it("resets duration and checkpoint state between native sessions", async () => {
    const state = createNativeProgressTrackingState();
    const session = createSession();

    await persistNativePlaybackProgress({ position: 780, duration: 1800, ended: false, reason: "close" }, state, session);
    resetNativeProgressTrackingState(state);
    await persistNativePlaybackProgress({ position: 12, duration: 0, ended: false, reason: "close" }, state, session);

    expect(persistWatchProgressCheckpointMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        currentTime: 12,
        resumeTime: 12,
        duration: 0,
      }),
      state.checkpointState,
      expect.objectContaining({ forceCloud: true }),
    );
  });
});
