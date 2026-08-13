// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { subscribeAndroidPermissionResume } from "./android-permission-resume";

describe("Android update permission resume", () => {
  it("fires once when the app becomes visible again", () => {
    const resume = vi.fn();
    subscribeAndroidPermissionResume(resume);

    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("pageshow"));

    expect(resume).toHaveBeenCalledTimes(1);
  });
});
