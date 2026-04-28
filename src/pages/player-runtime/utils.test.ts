import { describe, expect, it } from "vitest";
import { createPlaybackRouteState, resolveFullscreenOrientationModeFromEnvironment } from "./utils";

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
});
