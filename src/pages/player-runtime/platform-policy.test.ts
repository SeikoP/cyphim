import { describe, expect, it } from "vitest";
import { getPlaybackPlatformProfile } from "./platform-policy";

describe("playback platform policy", () => {
  it("uses desktop defaults for the regular runtime", () => {
    expect(getPlaybackPlatformProfile(false)).toEqual({
      platformTarget: "desktop",
      startupTimeoutMs: 12000,
      startupRetryIntervalMs: 180,
      startupRetryAttempts: 18,
      autoHideDelayMs: 1200,
      defaultAspectMode: "contain",
      fullscreenAspectModeLandscape: "contain",
      fullscreenAspectModePortrait: "contain",
      initialSidebarOpen: true,
      theaterModeDefault: false,
      allowVideoFullscreenFallback: true,
      compactUi: false,
      showCenterTransportWhilePlaying: true,
    });
  });

  it("uses adaptive fullscreen defaults for android compact runtime", () => {
    expect(getPlaybackPlatformProfile(true)).toEqual({
      platformTarget: "android",
      startupTimeoutMs: 15000,
      startupRetryIntervalMs: 220,
      startupRetryAttempts: 24,
      autoHideDelayMs: 3000,
      defaultAspectMode: "contain",
      fullscreenAspectModeLandscape: "contain",
      fullscreenAspectModePortrait: "contain",
      initialSidebarOpen: false,
      theaterModeDefault: true,
      allowVideoFullscreenFallback: true,
      compactUi: true,
      showCenterTransportWhilePlaying: false,
    });
  });
});
