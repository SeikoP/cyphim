// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DesktopPlayerOverlay } from "./DesktopPlayerOverlay";

function renderOverlay(overrides: Partial<Parameters<typeof DesktopPlayerOverlay>[0]> = {}) {
  const onNextEpisode = vi.fn();
  render(
    <DesktopPlayerOverlay
      controlsVisible
      isDesktopPlayerExpanded={false}
      movieTitle="Phim A"
      episodeName="Tập 1"
      metaHint=""
      autoplayCountdown={0}
      nextEpisodeLabel="Tập 2"
      onNextEpisode={onNextEpisode}
      isPlaying={false}
      playbackTime={1440}
      playbackDuration={1440}
      playbackDurationLabel="24:00"
      progressTrackStyle={{}}
      sidebarOpen={false}
      isFullscreen={false}
      isLightsOff={false}
      isTheaterMode={false}
      onSeekBy={vi.fn()}
      onTogglePlayPause={vi.fn()}
      onSeekChange={vi.fn()}
      onBeginSliderSeek={vi.fn()}
      onFinishSliderSeek={vi.fn()}
      onToggleSidebar={vi.fn()}
      onToggleFullscreen={vi.fn()}
      onToggleLightsOff={vi.fn()}
      onToggleTheaterMode={vi.fn()}
      {...overrides}
    />
  );
  return { onNextEpisode };
}

describe("nút Tập sau trên player", () => {
  it("vẫn hiện sau khi phát hết dù autoplay tắt hoặc đã huỷ đếm ngược", () => {
    const { onNextEpisode } = renderOverlay({ isPlaybackEnded: true });
    fireEvent.click(screen.getByRole("button", { name: "Chuyển sang Tập 2" }));
    expect(onNextEpisode).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Tập sau")).toBeTruthy();
  });

  it("hiện đếm ngược khi autoplay đang chạy", () => {
    renderOverlay({ autoplayCountdown: 4 });
    expect(screen.getByText("Tập sau · 4s")).toBeTruthy();
  });

  it("không hiện khi đang xem giữa chừng", () => {
    renderOverlay();
    expect(screen.queryByRole("button", { name: "Chuyển sang Tập 2" })).toBeNull();
  });
});
