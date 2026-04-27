import { describe, expect, it } from "vitest";
import { getAutoplayProgressPercent, resolveAutoplayCountdownSeconds, resolveResumeSeed, shouldResolveStoredResume } from "./preferences";

describe("player runtime preferences", () => {
  it("keeps stored resume in auto mode and clears it in restart mode", () => {
    expect(resolveResumeSeed(96, "auto")).toBe(96);
    expect(resolveResumeSeed(96, "restart")).toBe(0);
    expect(shouldResolveStoredResume("auto")).toBe(true);
    expect(shouldResolveStoredResume("restart")).toBe(false);
  });

  it("normalizes autoplay countdown to supported values", () => {
    expect(resolveAutoplayCountdownSeconds(5)).toBe(5);
    expect(resolveAutoplayCountdownSeconds(10)).toBe(10);
    expect(resolveAutoplayCountdownSeconds(15)).toBe(15);
    expect(resolveAutoplayCountdownSeconds(99)).toBe(15);
  });

  it("computes autoplay progress from configured countdown", () => {
    expect(getAutoplayProgressPercent(10, 10)).toBe(100);
    expect(getAutoplayProgressPercent(5, 10)).toBe(50);
    expect(getAutoplayProgressPercent(0, 10)).toBe(0);
  });
});
