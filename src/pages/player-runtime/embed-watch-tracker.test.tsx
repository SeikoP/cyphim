// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEmbedWatchTracker } from "./embed-watch-tracker";

describe("embed watch tracker", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("records the opened episode once after a short dwell", () => {
    const onTrack = vi.fn();
    renderHook(() => useEmbedWatchTracker({ enabled: true, identityKey: "phim::tap-1", onTrack }));
    vi.advanceTimersByTime(3000);
    expect(onTrack).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(onTrack).toHaveBeenCalledTimes(1);
  });

  it("does not record an episode the user left quickly, and records the new one after switching", () => {
    const onTrack = vi.fn();
    const { rerender } = renderHook(
      ({ key }) => useEmbedWatchTracker({ enabled: true, identityKey: key, onTrack }),
      { initialProps: { key: "phim::tap-1" } },
    );
    vi.advanceTimersByTime(2000);
    rerender({ key: "phim::tap-2" });
    vi.advanceTimersByTime(5000);
    expect(onTrack).toHaveBeenCalledTimes(1);
  });

  it("stays idle when the source is not an embed", () => {
    const onTrack = vi.fn();
    renderHook(() => useEmbedWatchTracker({ enabled: false, identityKey: "phim::tap-1", onTrack }));
    vi.advanceTimersByTime(10000);
    expect(onTrack).not.toHaveBeenCalled();
  });
});
