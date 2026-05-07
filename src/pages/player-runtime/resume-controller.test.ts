import { describe, expect, it } from "vitest";
import { createResumeController } from "./resume-controller";

describe("resume controller", () => {
  it("resets pending resume and progress from route state", () => {
    const controller = createResumeController();

    controller.reset(42);

    expect(controller.getPendingResume()).toBe(42);
    expect(controller.getLatestProgress()).toEqual({
      currentTime: 42,
      duration: 0,
      resumeTime: 42,
    });
    expect(controller.getLastPersistedResume()).toBe(42);
    expect(controller.getLastCloudSyncTime()).toBe(42);
  });

  it("accepts resolved resume only before the current session has meaningfully progressed", () => {
    const controller = createResumeController();

    expect(
      controller.queueResolvedResume({
        candidateResumeTime: 86,
        currentPlaybackTime: 0,
        duration: 120,
      })
    ).toBe(true);
    expect(controller.getPendingResume()).toBe(86);

    expect(
      controller.queueResolvedResume({
        candidateResumeTime: 120,
        currentPlaybackTime: 8,
        duration: 180,
      })
    ).toBe(false);
    expect(controller.getPendingResume()).toBe(86);
  });

  it("applies resume with duration clamp and clears the pending target once reached", () => {
    const controller = createResumeController();
    const video = {
      currentTime: 0,
      duration: 100,
    } as HTMLVideoElement;

    controller.reset(140);

    expect(controller.applyToVideo(video)).toBe(true);
    expect(video.currentTime).toBe(98);
    expect(controller.getLatestProgress().resumeTime).toBe(98);

    expect(controller.applyToVideo(video)).toBe(false);
    expect(controller.getPendingResume()).toBe(0);
  });

  it("keeps a forced resume pending until metadata exposes a seekable duration", () => {
    const controller = createResumeController();
    const video = {
      currentTime: 0,
      duration: Number.NaN,
    } as HTMLVideoElement;

    controller.reset(507);

    expect(controller.applyToVideo(video)).toBe(false);
    expect(controller.getPendingResume()).toBe(507);
    expect(video.currentTime).toBe(0);

    Object.defineProperty(video, "duration", {
      configurable: true,
      value: 1,
    });

    expect(controller.applyToVideo(video)).toBe(false);
    expect(controller.getPendingResume()).toBe(507);
    expect(video.currentTime).toBe(0);

    Object.defineProperty(video, "duration", {
      configurable: true,
      value: 1383,
    });

    expect(controller.applyToVideo(video)).toBe(true);
    expect(video.currentTime).toBe(507);
    expect(controller.getLatestProgress()).toEqual({
      currentTime: 507,
      duration: 1383,
      resumeTime: 507,
    });
  });

  it("clears pending resume immediately after a user-initiated seek", () => {
    const controller = createResumeController();

    controller.reset(64);
    controller.markUserSeek(18);

    expect(controller.getPendingResume()).toBe(0);
    expect(controller.getLatestProgress()).toEqual({
      currentTime: 18,
      duration: 0,
      resumeTime: 64,
    });
  });

  it("picks the newest progress between route, local, and cloud items", () => {
    const controller = createResumeController();

    const picked = controller.resolveNewestProgress(
      24,
      {
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        currentTime: 20,
        resumeTime: 21,
        duration: 100,
        updatedAt: 1000,
      },
      {
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        currentTime: 18,
        resumeTime: 40,
        duration: 100,
        updatedAt: 1000,
      }
    );

    expect(picked?.resumeTime).toBe(40);
  });
});
