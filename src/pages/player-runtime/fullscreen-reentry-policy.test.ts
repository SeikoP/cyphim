import { describe, expect, it } from "vitest";
import { shouldDelayFullscreenReentryConfirmation } from "./fullscreen-reentry-policy";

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
});
