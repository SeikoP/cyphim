// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtimeMock = vi.hoisted(() => ({
  value: null as null | ReturnType<typeof createPlaybackRuntimeMock>,
}));

const setPlayerOrientationSpy = vi.hoisted(() => vi.fn());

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
      playerError: null,
      resolvedEmbedUrl: "",
      resolvedM3u8Url: "https://stream.example/tap-2.m3u8",
      resolvedMpegtsUrl: "",
      resolvedMediaUrl: "",
      isResolvingSource: false,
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
      exitPlayerFullscreen: vi.fn(),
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
      enterLandscapeFullscreen: vi.fn(),
      toggleFullscreenOrientation: vi.fn(),
      toggleAspectMode: vi.fn(),
      setAspectMode: vi.fn(),
      handleQualityChange: vi.fn(),
      onSeekChange: vi.fn(),
      beginSliderSeek: vi.fn(),
      finishSliderSeek: vi.fn(),
      setSleepTimer: vi.fn(),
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
    setPlayerOrientation: (...args: unknown[]) => setPlayerOrientationSpy(...args),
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
    setPlayerOrientationSpy.mockReset();
    setPlayerOrientationSpy.mockResolvedValue(undefined);
  });

  it("renders the simplified transport overlay and keeps secondary actions out of the chrome", () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Thoát toàn màn hình" })).toBeTruthy();
    expect(document.querySelector(".cp-player-mobile-overlay--fullscreen .cp-player-mobile-meta")).toBeTruthy();
    expect(document.querySelector(".cp-player-mobile-overlay--fullscreen .cp-player-mobile-meta--camera-safe")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua lùi 10 giây" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua tới 10 giây" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Chọn tập" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xoay màn hình" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tùy chọn phát" })).toBeNull();
    expect(screen.getByLabelText("Thanh tua video").className).toContain("cp-player-progress-touch-fullscreen-landscape");
    expect(screen.getByText("Phim A")).toBeTruthy();
    expect(screen.queryByText("Nguồn phát:")).toBeNull();
    expect(screen.queryByText("Chất lượng:")).toBeNull();
    expect(screen.getByText("25:00")).toBeTruthy();
  });

  it("keeps Android controls visible while paused", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isPlaying: false,
      controlsVisible: true,
      phase: "paused",
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(document.querySelector(".cp-player-mobile-overlay.is-visible")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Phát" })).toBeTruthy();
  });

  it("hides transient Android recovery messages", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      playerError: "Đường truyền tạm chậm, đang thử khôi phục phát.",
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.queryByText("Đường truyền tạm chậm, đang thử khôi phục phát.")).toBeNull();
  });

  it("does not bring controls back on the mouse event browsers send after a tap", () => {
    runtimeMock.value = createPlaybackRuntimeMock({ controlsVisible: false });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    fireEvent.mouseMove(document.querySelector(".cp-player-stage") as HTMLElement);
    expect(runtimeMock.value?.actions.revealControls).not.toHaveBeenCalled();
  });

  it("uses the top-right fullscreen action in normal mode", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isFullscreen: false,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { name: "Phim A" })).toBeTruthy();
    expect(screen.getByText("Tập 2 · 2:05 / 25:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Toàn màn hình" })).toBeTruthy();
    expect(document.querySelector(".cp-player-mobile-overlay--inline .cp-player-mobile-meta--inline")).toBeTruthy();
    expect(document.querySelector(".cp-player-stage--android")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Phát Tập 2" }).getAttribute("aria-current")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Đổi nguồn và chất lượng" }));
    expect(runtimeMock.value?.actions.openSidebarSheet).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Toàn màn hình" }));
    expect(runtimeMock.value?.actions.onToggleFullscreen).toHaveBeenCalledTimes(1);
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
    expect(screen.getByText("Tùy chọn phát · Tập 2")).toBeTruthy();
    expect(screen.queryByText("Đang phát")).toBeNull();
    expect(screen.getByText("Chọn tập / Server / Chất lượng")).toBeTruthy();
    expect(screen.getByText("Tải tập hiện tại")).toBeTruthy();
    const serverSelect = screen.getByRole("combobox", { name: "Chọn server phát" }) as HTMLSelectElement;
    expect(serverSelect.value).toBe("VIP");
    const currentEpisodeButton = screen.getByRole("button", { name: "Phát Tập 2" });
    expect(currentEpisodeButton).toBeTruthy();
    expect(currentEpisodeButton.getAttribute("aria-current")).toBe("true");
    expect(screen.queryByText("Điều khiển nhanh")).toBeNull();
    expect(screen.queryByText("Hẹn giờ tắt")).toBeNull();
  });

  it("keeps Android fullscreen active when selecting an episode from the fullscreen sheet", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isFullscreen: true,
      sidebarOpen: true,
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Phát Tập 1" }));

    expect(runtimeMock.value?.actions.jumpToEpisode).toHaveBeenCalledWith(
      expect.objectContaining({ slug: "tap-1", name: "Tập 1" }),
      "VIP",
    );
    expect(runtimeMock.value?.actions.closeSidebarSheet).toHaveBeenCalledTimes(1);
    expect(runtimeMock.value?.actions.onToggleFullscreen).not.toHaveBeenCalled();
    expect(container.querySelector(".cp-player-shell-fullscreen")).toBeTruthy();
  });

  it("locks Android back exits from fullscreen back to portrait", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isFullscreen: true,
      fullscreenOrientationMode: "landscape",
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(window.__CP_HANDLE_ANDROID_BACK__?.()).toBe(true);

    expect(runtimeMock.value?.actions.exitPlayerFullscreen).toHaveBeenCalledWith({ lockOrientationMode: "portrait" });
    expect(setPlayerOrientationSpy).not.toHaveBeenCalled();
    expect(runtimeMock.value?.actions.onToggleFullscreen).not.toHaveBeenCalled();
  });

  it("changes episode straight from the list under the video", () => {
    runtimeMock.value = createPlaybackRuntimeMock({ isFullscreen: false });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%201&episodeSlug=tap-1&serverName=VIP&m3u8Url=https://stream.example/tap-1.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    const episodeTwo = expect.objectContaining({ slug: "tap-2" });
    fireEvent.click(screen.getByRole("button", { name: "Phát Tập 2" }));
    expect(runtimeMock.value?.actions.jumpToEpisode).toHaveBeenLastCalledWith(episodeTwo, "VIP");

    fireEvent.click(screen.getByRole("button", { name: "Chuyển sang Tập 2" }));
    expect(runtimeMock.value?.actions.jumpToEpisode).toHaveBeenCalledTimes(2);
    expect(runtimeMock.value?.actions.openSidebarSheet).not.toHaveBeenCalled();
  });

  it("opens a long inline episode list at the range being watched", () => {
    const manyEpisodes = createEpisodeItems(130);
    runtimeMock.value = createPlaybackRuntimeMock({
      isFullscreen: false,
      availableServers: [{ name: "VIP", items: manyEpisodes }],
    });
    runtimeMock.value.currentServer = { name: "VIP", items: manyEpisodes };

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%2055&episodeSlug=tap-55&serverName=VIP&m3u8Url=https://stream.example/tap-55.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "41-60" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Phát Tập 55" }).getAttribute("aria-current")).toBe("true");
    expect(screen.queryByRole("button", { name: "Phát Tập 1" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "121-130" }));
    expect(screen.getByRole("button", { name: "Phát Tập 130" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Phát Tập 55" })).toBeNull();
  });

  it("keeps a way back and the episode list but no speed control for embed sources", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isFullscreen: false,
      playerKind: "embed",
      resolvedM3u8Url: "",
      resolvedEmbedUrl: "https://embed.example/2",
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Quay lại chi tiết phim" }).getAttribute("href")).toBe("/phim/phim-a");
    expect(screen.getByRole("button", { name: "Phát Tập 1" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Tốc độ phát" })).toBeNull();
  });

  it("uses the same large-episode navigator inside the Android options sheet", () => {
    const manyEpisodes = createEpisodeItems(130);
    runtimeMock.value = createPlaybackRuntimeMock({
      sidebarOpen: true,
      availableServers: [{ name: "VIP", items: manyEpisodes }],
    });
    runtimeMock.value.currentServer = { name: "VIP", items: manyEpisodes };

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%2055&episodeSlug=tap-55&serverName=VIP&m3u8Url=https://stream.example/tap-55.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("dialog", { name: "Tùy chọn phát" })).toBeTruthy();
    expect(screen.getByText("Tùy chọn phát · Tập 55")).toBeTruthy();
    expect(screen.queryByText("Đang phát")).toBeNull();
    expect(document.querySelector(".cp-player-options-layout")).toBeTruthy();
    expect(document.querySelector(".cp-player-options-panel .cp-android-episode-jump-card--compact")).toBeTruthy();
    expect(screen.queryByLabelText("Nhảy tới tập")).toBeNull();
    expect(screen.queryByRole("button", { name: "Đi tới" })).toBeNull();
    expect(screen.getByText("Tập 46-63 / 130")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "101-130" }));

    expect(screen.getByText("Tập 101-118 / 130")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cửa sổ tập sau" }));
    expect(screen.getByText("Tập 113-130 / 130")).toBeTruthy();
  });

  it("switches to the next episode immediately from the Android overlay", () => {
    const nextEpisode = { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://stream.example/2.m3u8" };
    runtimeMock.value = createPlaybackRuntimeMock({
      autoplayCountdown: 5,
      nextEpisode,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%201&episodeSlug=tap-1&serverName=VIP&m3u8Url=https://stream.example/tap-1.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Chuyển sang Tập 2" }));

    expect(runtimeMock.value?.actions.clearAutoplay).toHaveBeenCalledTimes(1);
    expect(runtimeMock.value?.actions.jumpToEpisode).toHaveBeenCalledWith(nextEpisode, "VIP");
  });

  it("hides the Android next episode shortcut until autoplay countdown starts", () => {
    const nextEpisode = { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://stream.example/2.m3u8" };
    runtimeMock.value = createPlaybackRuntimeMock({
      autoplayCountdown: 0,
      nextEpisode,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%201&episodeSlug=tap-1&serverName=VIP&m3u8Url=https://stream.example/tap-1.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "Chuyển sang Tập 2" })).toBeNull();
  });
});
