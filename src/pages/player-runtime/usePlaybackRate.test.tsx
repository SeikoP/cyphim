// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePlaybackRate } from "./usePlaybackRate";

describe("usePlaybackRate", () => {
  it("applies the chosen speed and keeps it when the player moves to another source", () => {
    const videoRef = { current: document.createElement("video") as HTMLVideoElement | null };
    const { result, rerender } = renderHook(({ source }) => usePlaybackRate(videoRef, source), {
      initialProps: { source: "tap-1" },
    });

    act(() => result.current.setPlaybackRate(1.5));
    expect(videoRef.current?.playbackRate).toBe(1.5);
    expect(videoRef.current?.defaultPlaybackRate).toBe(1.5);

    videoRef.current = document.createElement("video");
    rerender({ source: "tap-2" });
    expect(videoRef.current.playbackRate).toBe(1.5);
  });
});
