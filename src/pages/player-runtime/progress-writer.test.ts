import { beforeEach, describe, expect, it, vi } from "vitest";
import { createResumeController } from "./resume-controller";

const { upsertContinueWatchingMock, recordWatchProgressMock, createWatchProgressSessionIdMock } = vi.hoisted(() => ({
  upsertContinueWatchingMock: vi.fn(),
  recordWatchProgressMock: vi.fn(),
  createWatchProgressSessionIdMock: vi.fn(() => "session-test"),
}));

vi.mock("../../services/library", () => ({
  upsertContinueWatching: upsertContinueWatchingMock,
}));

vi.mock("../../services/cloud", () => ({
  createWatchProgressSessionId: createWatchProgressSessionIdMock,
  recordWatchProgress: recordWatchProgressMock,
}));

import { createPlaybackProgressWriter } from "./progress-writer";

describe("playback progress writer", () => {
  beforeEach(() => {
    upsertContinueWatchingMock.mockReset();
    recordWatchProgressMock.mockReset();
    recordWatchProgressMock.mockResolvedValue(undefined);
    createWatchProgressSessionIdMock.mockClear();
    createWatchProgressSessionIdMock.mockReturnValue("session-test");
  });

  it("captures progress locally and only pushes cloud after a meaningful resume delta", () => {
    const controller = createResumeController();
    controller.reset(0);

    const writer = createPlaybackProgressWriter({
      controller,
      createPayload: (currentTime, duration, resumeTime) => ({
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        currentTime,
        resumeTime,
        duration,
        updatedAt: 1,
      }),
    });

    const video = {
      currentTime: 10.2,
      duration: 120,
    } as HTMLVideoElement;

    writer.capture(video, false);
    expect(upsertContinueWatchingMock).toHaveBeenCalledTimes(1);
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(1);

    video.currentTime = 10.6;
    writer.capture(video, false);
    expect(upsertContinueWatchingMock).toHaveBeenCalledTimes(1);
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(1);

    video.currentTime = 14.4;
    writer.capture(video, false);
    expect(upsertContinueWatchingMock).toHaveBeenCalledTimes(1);
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(1);

    video.currentTime = 15.6;
    writer.capture(video, false);
    expect(upsertContinueWatchingMock).toHaveBeenCalledTimes(2);
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(1);

    video.currentTime = 31;
    writer.capture(video, false);
    expect(upsertContinueWatchingMock).toHaveBeenCalledTimes(3);
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(2);
  });

  it("forces keep and cloud sync on explicit flush", () => {
    const controller = createResumeController();
    const writer = createPlaybackProgressWriter({
      controller,
      createPayload: (currentTime, duration, resumeTime) => ({
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        currentTime,
        resumeTime,
        duration,
        updatedAt: 1,
      }),
    });

    const video = {
      currentTime: 24,
      duration: 120,
    } as HTMLVideoElement;

    writer.capture(video, true);

    expect(upsertContinueWatchingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 24,
        resumeTime: 24,
        duration: 120,
      }),
      { forceKeep: true }
    );
    expect(recordWatchProgressMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 24,
        resumeTime: 24,
      }),
      { forceCloud: true, forceKeep: true, sessionId: "session-test" }
    );
  });

  it("persists snapshot checkpoints from non-video runtimes such as the Android native player", () => {
    const controller = createResumeController();
    controller.reset(0);

    const writer = createPlaybackProgressWriter({
      controller,
      createPayload: (currentTime, duration, resumeTime) => ({
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        currentTime,
        resumeTime,
        duration,
        updatedAt: 1,
      }),
    });

    writer.persistSnapshot(
      {
        currentTime: 33,
        duration: 120,
        resumeTime: 33,
      },
      {
        forceCloud: true,
      }
    );

    expect(controller.getLatestProgress()).toEqual({
      currentTime: 33,
      duration: 120,
      resumeTime: 33,
    });
    expect(upsertContinueWatchingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 33,
        resumeTime: 33,
        duration: 120,
      }),
      { forceKeep: undefined }
    );
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(1);
  });

  it("stores the ending duration as the final progress snapshot", () => {
    const controller = createResumeController();
    const writer = createPlaybackProgressWriter({
      controller,
      createPayload: (currentTime, duration, resumeTime) => ({
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        currentTime,
        resumeTime,
        duration,
        updatedAt: 1,
      }),
    });

    const video = {
      currentTime: 119.8,
      duration: 120,
    } as HTMLVideoElement;

    writer.handleEnded(video);

    expect(controller.getLatestProgress()).toEqual({
      currentTime: 120,
      duration: 120,
      resumeTime: 120,
    });
    expect(upsertContinueWatchingMock).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 120,
        resumeTime: 120,
        duration: 120,
      }),
      { forceKeep: undefined }
    );
    expect(recordWatchProgressMock).toHaveBeenCalledTimes(1);
  });
});
