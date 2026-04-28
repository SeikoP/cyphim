// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtimeMock = vi.hoisted(() => ({
  value: null as null | ReturnType<typeof createPlaybackRuntimeMock>,
}));

function createPlaybackRuntimeMock(overrides?: Record<string, unknown>) {
  return {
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
      playbackSurface: "web",
      isNativePlayerActive: false,
      qualityOptions: [],
      selectedQualityLevel: -1,
      sidebarOpen: false,
      isTheaterMode: true,
      isFullscreen: true,
      fullscreenOrientationMode: "landscape",
      playerAspectMode: "contain",
      controlsVisible: true,
      isPlayerLocked: false,
      isPlaying: true,
      playbackTime: 125,
      playbackDuration: 1500,
      brightnessLevel: 1,
      gestureHud: null,
      seekFlash: null,
      ...overrides,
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
  };
}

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
  usePlaybackRuntime: () => runtimeMock.value,
}));

import { PlayerPage } from "./PlayerPage";

describe("PlayerPage android inline controls", () => {
  beforeEach(() => {
    runtimeMock.value = createPlaybackRuntimeMock();
  });

  it("renders the simplified transport overlay and keeps secondary actions out of the chrome", () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Thoát toàn màn hình" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua lùi 10 giây" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua tới 10 giây" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tùy chọn phát" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Khóa điều khiển" })).toBeNull();
    expect(screen.queryByText("Đổi tỷ lệ video, hiện tại Vừa khung")).toBeNull();
  });

  it("shows playback actions inside the Android options sheet", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      sidebarOpen: true,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("dialog", { name: "Tùy chọn phát" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xoay dọc" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tỷ lệ video: Vừa khung" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Khóa điều khiển" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chọn VIP" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Phát Tập 2" })).toBeTruthy();
  });
});
