import { describe, expect, it } from "vitest";
import { getPlaybackPlatformProfile } from "./platform-policy";

describe("playback platform policy", () => {
  it("uses desktop defaults for the regular runtime", () => {
    expect(getPlaybackPlatformProfile(false)).toEqual({
      startupTimeoutMs: 3000,
      startupRetryIntervalMs: 180,
      startupRetryAttempts: 18,
      autoHideDelayMs: 2600,
      defaultAspectMode: "contain",
      fullscreenAspectMode: "contain",
      initialSidebarOpen: true,
      theaterModeDefault: false,
      allowVideoFullscreenFallback: true,
      compactUi: false,
    });
  });

  it("uses adaptive fullscreen defaults for android compact runtime", () => {
    expect(getPlaybackPlatformProfile(true)).toEqual({
      startupTimeoutMs: 4000,
      startupRetryIntervalMs: 220,
      startupRetryAttempts: 24,
      autoHideDelayMs: 2600,
      defaultAspectMode: "contain",
      fullscreenAspectMode: "cover",
      initialSidebarOpen: false,
      theaterModeDefault: true,
      allowVideoFullscreenFallback: true,
      compactUi: true,
    });
  });
});
