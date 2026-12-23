// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtimeMock = vi.hoisted(() => ({
  usePlaybackRuntime: vi.fn(),
}));

function createEpisodeItems(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    name: `Tập ${index + 1}`,
    slug: `tap-${index + 1}`,
    link_embed: `https://embed.example/${index + 1}`,
    link_m3u8: `https://stream.example/${index + 1}.m3u8`,
  }));
}

function createPlaybackRuntimeMock(overrides?: Record<string, unknown>) {
  const defaultEpisodes = createEpisodeItems(2);
  return {
    state: {
      startupIssue: null,
      playerError: null,
      resolvedEmbedUrl: "https://embed.example/tap-2",
      resolvedM3u8Url: "https://stream.example/tap-2.m3u8",
      resolvedMpegtsUrl: "",
      resolvedMediaUrl: "",
      isResolvingSource: false,
      episodeMetadataStatus: "ready",
      resumeResolutionStatus: "ready",
      effectiveResumeAt: 125,
      availableServers: [
        {
          name: "VIP",
          items: defaultEpisodes,
        },
      ],
      resolvedServerName: "VIP",
      autoplayCountdown: 0,
      nextEpisode: null,
      playerKind: "hls",
      playbackSurface: "web",
      qualityOptions: [],
      selectedQualityLevel: -1,
      sidebarOpen: false,
      isTheaterMode: true,
      isLightsOff: false,
      isFullscreen: true,
      fullscreenOrientationMode: "landscape",
      isAutoRotateEnabled: false,
      playerAspectMode: "contain",
      controlsVisible: true,
      isPointerInsidePlayer: false,
      isPlayerLocked: false,
      isPlaying: true,
      playbackTime: 125,
      playbackDuration: 1500,
      isSeekingSlider: false,
      brightnessLevel: 1,
      sleepTimerMinutes: 0,
      sleepTimerRemainingSeconds: 0,
      gestureHud: null,
      seekFlash: null,
      ...overrides,
    },
    playerContainerRef: { current: null },
    videoRef: { current: null },
    currentServer: {
      name: "VIP",
      items: defaultEpisodes,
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
      handlePlayerPointerEnter: vi.fn(),
      handlePlayerPointerLeave: vi.fn(),
      handleGesturePointerDown: vi.fn(),
      handleGesturePointerMove: vi.fn(),
      finishMobileGesture: vi.fn(),
      cancelMobileGesture: vi.fn(),
      togglePlayerLock: vi.fn(),
      toggleFullscreenOrientation: vi.fn(),
      toggleAspectMode: vi.fn(),
      handleQualityChange: vi.fn(),
      onSeekChange: vi.fn(),
      beginSliderSeek: vi.fn(),
      finishSliderSeek: vi.fn(),
      clearAutoplay: vi.fn(),
      onChangeServer: vi.fn(),
      onChangeSourcePreference: vi.fn(),
      jumpToEpisode: vi.fn(),
      setIsTheaterMode: vi.fn(),
      setIsLightsOff: vi.fn(),
      setSidebarOpen: vi.fn(),
    },
  };
}

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => true,
}));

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
      openOfflineItemById: vi.fn(),
    },
}));

vi.mock("../services/offline-downloads", () => ({
  getOfflineDownloads: () => [],
  onOfflineDownloadsUpdated: () => () => {},
}));

vi.mock("../services/offline-source", () => ({
  inferOfflineSourceType: () => "hls",
}));

vi.mock("../services/text", () => ({
  decodeUnicode: (value: string) => value,
  formatEpisodeLabel: (value: string) => value,
}));

vi.mock("../services/api", () => ({
  decodeUnicode: (value: string) => value,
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
  usePlaybackRuntime: runtimeMock.usePlaybackRuntime,
}));

import { PlayerPage } from "./PlayerPage";

describe("PlayerPage Android WebView primary playback", () => {
  beforeEach(() => {
    runtimeMock.usePlaybackRuntime.mockReset();
    runtimeMock.usePlaybackRuntime.mockReturnValue(createPlaybackRuntimeMock());
  });

  it("uses the WebView video surface for Android direct HLS playback", () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8&embedUrl=https://embed.example/tap-2"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(document.querySelector("video")).toBeTruthy();
    expect(screen.queryByText("Trình phát Android")).toBeNull();
    expect(screen.queryByText("Đang mở trình phát Android")).toBeNull();
    expect(screen.queryByText("Trình phát Android đã đóng mà không trả kết quả. Bạn có thể mở lại.")).toBeNull();
    expect(runtimeMock.usePlaybackRuntime).toHaveBeenCalledWith(
      expect.objectContaining({
        preferNativeDirectPlayback: false,
      }),
    );
  });

  it("keeps Android compact controls on top of the WebView video player", () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Thoát toàn màn hình" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua lùi 10 giây" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua tới 10 giây" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chọn tập" })).toBeTruthy();
    expect(screen.getByLabelText("Thanh tua video")).toBeTruthy();
  });

  it("shows branded loading only until the first playback starts", () => {
    const playerRoute = "/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8&posterUrl=https://images.example/phim-a.jpg";
    const { rerender } = render(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );

    const video = document.querySelector("video");
    expect(video).toBeTruthy();
    expect(screen.getByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeTruthy();

    fireEvent.playing(video!);
    expect(screen.queryByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeNull();

    fireEvent.waiting(video!);
    expect(screen.queryByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeNull();

    Object.defineProperty(video!, "paused", { configurable: true, value: false });
    Object.defineProperty(video!, "readyState", {
      configurable: true,
      value: HTMLMediaElement.HAVE_FUTURE_DATA,
    });

    runtimeMock.usePlaybackRuntime.mockReturnValue(createPlaybackRuntimeMock({
      resolvedM3u8Url: "https://stream.example/tap-3.m3u8",
    }));
    rerender(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeTruthy();

    runtimeMock.usePlaybackRuntime.mockReturnValue(createPlaybackRuntimeMock());
    rerender(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );
    expect(screen.getByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeTruthy();
  });

  it("keeps the Android video element and fullscreen shell while switching episodes", () => {
    const playerRoute = "/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8&posterUrl=https://images.example/phim-a.jpg";
    const { rerender } = render(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );

    const currentVideo = document.querySelector("video");
    expect(currentVideo).toBeTruthy();
    fireEvent.playing(currentVideo!);

    runtimeMock.usePlaybackRuntime.mockReturnValue(createPlaybackRuntimeMock({
      resolvedM3u8Url: "https://stream.example/tap-3.m3u8",
      isFullscreen: true,
    }));
    rerender(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(document.querySelector("video")).toBe(currentVideo);
    expect(document.querySelector(".cp-player-shell")?.className).toContain("cp-player-shell-fullscreen-landscape");
    expect(screen.getByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeTruthy();

    fireEvent.playing(currentVideo!);
    expect(screen.queryByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeNull();
  });

  it("resets loading for the attached media source when an unused MPEG-TS fallback stays unchanged", () => {
    runtimeMock.usePlaybackRuntime.mockReturnValue(createPlaybackRuntimeMock({
      playerKind: "media",
      resolvedM3u8Url: "",
      resolvedMediaUrl: "https://stream.example/tap-2-a.mp4",
      resolvedMpegtsUrl: "https://stream.example/fallback.ts",
    }));
    const playerRoute = "/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP";
    const { rerender } = render(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );
    fireEvent.playing(document.querySelector("video")!);

    runtimeMock.usePlaybackRuntime.mockReturnValue(createPlaybackRuntimeMock({
      playerKind: "media",
      resolvedM3u8Url: "",
      resolvedMediaUrl: "https://stream.example/tap-2-b.mp4",
      resolvedMpegtsUrl: "https://stream.example/fallback.ts",
    }));
    rerender(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("status", { name: "Đang chuẩn bị phát Phim A" })).toBeTruthy();
  });

  it("keeps Android episode switches on the current WebView source when both sources exist", () => {
    const runtime = createPlaybackRuntimeMock({ isFullscreen: false, sidebarOpen: true });
    runtimeMock.usePlaybackRuntime.mockReturnValue(runtime);

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%201&episodeSlug=tap-1&serverName=VIP&m3u8Url=https://stream.example/1.m3u8&embedUrl=https://embed.example/1"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    fireEvent.click(within(screen.getByRole("dialog", { name: "Tùy chọn phát" })).getByRole("button", { name: "Phát Tập 2" }));

    expect(runtime.actions.jumpToEpisode).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: "tap-2",
        link_embed: "https://embed.example/2",
        link_m3u8: "https://stream.example/2.m3u8",
      }),
      "VIP",
    );
    expect(runtime.actions.jumpToEpisode).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), "embed");
  });
});
