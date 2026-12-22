import { describe, expect, it } from "vitest";
import { createPlaybackRouteState, pickNewestProgress, resolveFullscreenOrientationModeFromEnvironment, isInSystemEdgeZone } from "./utils";

describe("player runtime utils", () => {
  it("prefers explicit screen orientation when available", () => {
    expect(
      resolveFullscreenOrientationModeFromEnvironment({
        orientationType: "portrait-primary",
        viewportWidth: 1920,
        viewportHeight: 1080,
      })
    ).toBe("portrait");
  });

  it("falls back to viewport dimensions when orientation type is unavailable", () => {
    expect(
      resolveFullscreenOrientationModeFromEnvironment({
        orientationType: null,
        viewportWidth: 720,
        viewportHeight: 1280,
      })
    ).toBe("portrait");

    expect(
      resolveFullscreenOrientationModeFromEnvironment({
        orientationType: "",
        viewportWidth: 1280,
        viewportHeight: 720,
      })
    ).toBe("landscape");
  });

  it("reads Android origin fallback from route params", () => {
    const routeState = createPlaybackRouteState(new URLSearchParams({
      movieSlug: "phim-a",
      movieName: "Phim A",
      episodeName: "Tập 1",
      originKind: "detail",
      originHref: "/phim/phim-a",
      originMovieSlug: "phim-a",
    }));

    expect(routeState.origin).toEqual({
      kind: "detail",
      href: "/phim/phim-a",
      movieSlug: "phim-a",
    });
  });

  it("reads completed resume state from route params", () => {
    const routeState = createPlaybackRouteState(new URLSearchParams({
      movieSlug: "phim-a",
      episodeName: "Tập 5",
      completed: "1",
    }));

    expect(routeState.completedResume).toBe(true);
  });

  it("reads force resume state from route params", () => {
    const routeState = createPlaybackRouteState(new URLSearchParams({
      movieSlug: "phim-a",
      episodeName: "Tập 6",
      resumeAt: "154",
      resumeMode: "force",
    }));

    expect(routeState.resumeAt).toBe(154);
    expect(routeState.forceResume).toBe(true);
  });

  it("prefers the higher resume checkpoint over a slightly newer stale timestamp", () => {
    const picked = pickNewestProgress(0, {
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 4",
      episodeSlug: "tap-4",
      currentTime: 280,
      resumeTime: 280,
      duration: 1200,
      updatedAt: Date.parse("2026-05-07T10:00:00.000Z"),
    }, {
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 4",
      episodeSlug: "tap-4",
      currentTime: 251,
      resumeTime: 251,
      duration: 1200,
      updatedAt: Date.parse("2026-05-07T10:00:05.000Z"),
    });

    expect(picked?.resumeTime).toBe(280);
  });
});

describe("isInSystemEdgeZone", () => {
  const rect = { top: 238, height: 184 } as DOMRect;

  it("accepts taps on the upper part of the small inline player", () => {
    expect(isInSystemEdgeZone(rect.top + 30, rect, false)).toBe(false);
  });

  it("leaves the top edge to the system in fullscreen", () => {
    expect(isInSystemEdgeZone(rect.top + 30, rect, true)).toBe(true);
    expect(isInSystemEdgeZone(rect.top + 90, rect, true)).toBe(false);
  });
});
