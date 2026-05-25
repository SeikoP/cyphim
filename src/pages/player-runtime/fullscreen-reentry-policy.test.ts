import { describe, expect, it } from "vitest";
import {
  shouldDelayFullscreenReentryConfirmation,
  shouldPreserveAndroidFullscreenOnReentryExit,
} from "./fullscreen-reentry-policy";

describe("fullscreen reentry policy", () => {
  it("delays Android confirmation when fullscreen is still active during an episode switch", () => {
    expect(shouldDelayFullscreenReentryConfirmation({
      isAndroidCompact: true,
      isTargetStillFullscreen: true,
    })).toBe(true);
  });

  it("keeps the immediate confirmation path for desktop fullscreen", () => {
    expect(shouldDelayFullscreenReentryConfirmation({
      isAndroidCompact: false,
      isTargetStillFullscreen: true,
    })).toBe(false);
  });

  it("preserves Android fullscreen when WebView exits during pending episode reentry", () => {
    expect(shouldPreserveAndroidFullscreenOnReentryExit({
      isAndroidCompact: true,
      isReentryPending: true,
      hasPostExitOrientation: false,
    })).toBe(true);
  });

  it("does not preserve fullscreen for an explicit Android fullscreen exit", () => {
    expect(shouldPreserveAndroidFullscreenOnReentryExit({
      isAndroidCompact: true,
      isReentryPending: true,
      hasPostExitOrientation: true,
    })).toBe(false);
  });
});
