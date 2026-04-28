// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlayerPage } from "./PlayerPage";

vi.mock("../contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      volume: 80,
      autoplay: true,
      resume_behavior: "auto",
      autoplay_countdown_seconds: 8,
      quality: "auto",
      subtitle_lang: "vi",
    },
    updateVolume: vi.fn(),
  }),
}));

vi.mock("../runtime", () => ({
  mediaRuntime: {
    startOfflineDownload: vi.fn(),
    openOfflineItemExternallyById: vi.fn(),
  },
}));

vi.mock("../services/offline-downloads", () => ({
  canOpenOfflineItemExternally: () => false,
  getOfflineDownloads: () => [],
  needsOfflineRemuxRedownload: () => false,
  onOfflineDownloadsUpdated: () => () => {},
}));

vi.mock("../services/offline-source", () => ({
  inferOfflineSourceType: () => "hls",
}));

vi.mock("../services/text", () => ({
  formatEpisodeLabel: (value: string) => value,
}));

vi.mock("../runtime/status/runtime-status", () => ({
  useRuntimeStatus: () => ({
    config: {
      device: "android",
      uiProfile: "android-compact",
    },
    capabilities: {
      offlineDownload: false,
    },
  }),
}));

vi.mock("./player-runtime/usePlaybackRuntime", () => ({
  usePlaybackRuntime: () => ({
    state: {
      playerError: null,
      resolvedEmbedUrl: "",
      resolvedM3u8Url: "https://stream.example/tap-2.m3u8",
      resolvedMpegtsUrl: "",
      resolvedMediaUrl: "",
      isResolvingSource: false,
      availableServers: [
        {
          name: "VIP",
          items: [
            { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
            { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://stream.example/2.m3u8" },
          ],
        },
      ],
      resolvedServerName: "VIP",
      autoplayCountdown: 0,
      nextEpisode: null,
      playerKind: "hls",
      playbackSurface: "native",
      isNativePlayerActive: true,
      qualityOptions: [],
      selectedQualityLevel: -1,
      sidebarOpen: false,
      isTheaterMode: true,
      isFullscreen: false,
      fullscreenOrientationMode: "landscape",
      playerAspectMode: "contain",
      controlsVisible: false,
      isPlayerLocked: false,
      isPlaying: true,
      playbackTime: 125,
      playbackDuration: 1500,
      brightnessLevel: 1,
      gestureHud: null,
      seekFlash: null,
    },
    playerContainerRef: { current: null },
    videoRef: { current: null },
    currentServer: {
      name: "VIP",
      items: [
        { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
        { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://stream.example/2.m3u8" },
      ],
    },
    currentQualityLabel: "auto",
    currentSourceLabel: "M3U8",
    progressPercent: 10,
    progressTrackStyle: { background: "transparent" },
    playbackDurationLabel: "25:00",
    autoplayProgressPercent: 0,
    compactOptionsLabel: "Tùy chọn phát",
    aspectModeLabel: "Vừa khung",
    hasCompactOptionsSheet: true,
    isAndroidCompact: true,
    actions: {
      togglePlayPause: vi.fn(),
      seekBy: vi.fn(),
      onToggleFullscreen: vi.fn(),
      revealControls: vi.fn(),
      hideControls: vi.fn(),
      syncPlayerViewport: vi.fn(),
      openSidebarSheet: vi.fn(),
      closeSidebarSheet: vi.fn(),
      handleGesturePointerDown: vi.fn(),
      handleGesturePointerMove: vi.fn(),
      finishMobileGesture: vi.fn(),
      cancelMobileGesture: vi.fn(),
      togglePlayerLock: vi.fn(),
      enterLandscapeFullscreen: vi.fn(),
      toggleFullscreenOrientation: vi.fn(),
      toggleAspectMode: vi.fn(),
      handleQualityChange: vi.fn(),
      onSeekChange: vi.fn(),
      beginSliderSeek: vi.fn(),
      finishSliderSeek: vi.fn(),
      relaunchNativePlayer: vi.fn(),
      clearAutoplay: vi.fn(),
      onChangeServer: vi.fn(),
      jumpToEpisode: vi.fn(),
      setIsTheaterMode: vi.fn(),
      setSidebarOpen: vi.fn(),
    },
  }),
}));

describe("PlayerPage android native shell", () => {
  it("renders the lean native coordinator instead of the old player page shell", () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Android Player")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tùy chọn phát" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Quay lại chi tiết phim" })).toBeTruthy();
    expect(screen.queryByText("Player dark-only, runtime playback thống nhất cho desktop lẫn Android compact.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Tải tập đang phát" })).toBeNull();
  });
});
