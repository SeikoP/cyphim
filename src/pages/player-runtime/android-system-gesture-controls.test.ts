import { describe, expect, it } from "vitest";
import {
  clampSystemPercent,
  resolveAndroidGestureStartBrightness,
  resolveAndroidGestureStartVolume,
} from "./android-system-gesture-controls";

describe("android system gesture controls", () => {
  it("uses cached system volume before app volume for Android gestures", () => {
    expect(resolveAndroidGestureStartVolume({
      appVolumePercent: 80,
      systemVolumePercent: 32,
    })).toBe(32);
  });

  it("uses cached system brightness before app overlay brightness", () => {
    expect(resolveAndroidGestureStartBrightness({
      appBrightnessLevel: 0.8,
      systemBrightnessPercent: 25,
    })).toBe(0.25);
  });

  it("clamps native system percent payloads", () => {
    expect(clampSystemPercent(-20)).toBe(0);
    expect(clampSystemPercent(140)).toBe(100);
  });
});
