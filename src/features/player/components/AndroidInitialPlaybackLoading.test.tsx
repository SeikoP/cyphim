// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { AndroidInitialPlaybackLoading } from "./AndroidInitialPlaybackLoading";

function AlreadyPlayingHarness() {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  return (
    <>
      <video
        ref={(video) => {
          videoRef.current = video;
          if (!video) return;
          Object.defineProperty(video, "paused", { configurable: true, value: false });
          Object.defineProperty(video, "readyState", {
            configurable: true,
            value: HTMLMediaElement.HAVE_FUTURE_DATA,
          });
        }}
      />
      <AndroidInitialPlaybackLoading
        videoRef={videoRef}
        posterUrl="https://images.example/phim-a.jpg"
        movieTitle="Phim A"
        episodeName="Tập 2"
      />
    </>
  );
}

describe("Android initial playback loading", () => {
  it("does not remain visible when playback already started before subscription", () => {
    render(<AlreadyPlayingHarness />);

    expect(screen.queryByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeNull();
  });
});
