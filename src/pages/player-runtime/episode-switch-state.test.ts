import { describe, expect, it } from "vitest";
import { buildPlaybackSwitchSessionPatch } from "./episode-switch-state";

describe("buildPlaybackSwitchSessionPatch", () => {
  it("keeps Android fullscreen state immediately while switching episodes", () => {
    expect(buildPlaybackSwitchSessionPatch({
      shouldKeepFullscreen: true,
      fullscreenOrientationMode: "landscape",
      fullscreenAspectModeLandscape: "contain",
      fullscreenAspectModePortrait: "cover",
    })).toEqual({
      controlsVisible: false,
      sidebarOpen: false,
      isCompactControlMenuOpen: false,
      startupIssue: null,
      playerError: null,
      isFullscreen: true,
      fullscreenOrientationMode: "landscape",
      playerAspectMode: "contain",
    });
  });

  it("does not force fullscreen for normal episode switches", () => {
    expect(buildPlaybackSwitchSessionPatch({
      shouldKeepFullscreen: false,
      fullscreenOrientationMode: "portrait",
      fullscreenAspectModeLandscape: "contain",
      fullscreenAspectModePortrait: "cover",
    })).toEqual({
      controlsVisible: true,
      sidebarOpen: false,
      isCompactControlMenuOpen: false,
      startupIssue: null,
      playerError: null,
    });
  });
});
