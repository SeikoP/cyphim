// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { attachDirectMediaSource } from "./source-adapters";

function createHooks() {
  return {
    onPhaseChange: vi.fn(),
    onMetadataReady: vi.fn(),
    onCanStart: vi.fn(),
    onFatalError: vi.fn(),
  };
}

describe("simple source adapters", () => {
  afterEach(() => vi.useRealTimers());

  it("reports a fatal error when the media element fails", () => {
    const video = document.createElement("video");
    const hooks = createHooks();
    attachDirectMediaSource({ video, url: "https://x/y.mp4", recoveryKey: "k", startupTimeoutMs: 5000, hooks } as never);
    video.dispatchEvent(new Event("error"));
    expect(hooks.onFatalError).toHaveBeenCalledTimes(1);
  });

  it("reports a fatal error when the source never loads metadata", () => {
    vi.useFakeTimers();
    const video = document.createElement("video");
    const hooks = createHooks();
    attachDirectMediaSource({ video, url: "https://x/y.mp4", recoveryKey: "k", startupTimeoutMs: 5000, hooks } as never);
    vi.advanceTimersByTime(5001);
    expect(hooks.onFatalError).toHaveBeenCalledTimes(1);
  });

  it("stays quiet after metadata loads or after detach", () => {
    vi.useFakeTimers();
    const video = document.createElement("video");
    const hooks = createHooks();
    const attachment = attachDirectMediaSource({ video, url: "https://x/y.mp4", recoveryKey: "k", startupTimeoutMs: 5000, hooks } as never);
    video.dispatchEvent(new Event("loadedmetadata"));
    vi.advanceTimersByTime(6000);
    attachment.detach();
    video.dispatchEvent(new Event("error"));
    expect(hooks.onFatalError).not.toHaveBeenCalled();
  });
});
