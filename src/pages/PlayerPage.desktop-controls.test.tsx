// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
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
      qualityOptions: [],
      selectedQualityLevel: -1,
      sidebarOpen: false,
      isTheaterMode: false,
      isLightsOff: false,
      isFullscreen: false,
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
    currentQualityLabel: "1080p",
    currentSourceLabel: "M3U8",
    progressPercent: 10,
    progressTrackStyle: { background: "transparent" },
    playbackDurationLabel: "25:00",
    autoplayProgressPercent: 0,
    compactOptionsLabel: "Tùy chọn phát",
    aspectModeLabel: "Vừa khung",
    hasCompactOptionsSheet: false,
    isAndroidCompact: false,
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
      enterLandscapeFullscreen: vi.fn(),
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
      device: "desktop",
      uiProfile: "desktop",
    },
    capabilities: {
      offlineDownload: true,
    },
  }),
}));

vi.mock("./player-runtime/usePlaybackRuntime", () => ({
  usePlaybackRuntime: () => runtimeMock.value,
}));

import { PlayerPage } from "./PlayerPage";

describe("PlayerPage desktop controls", () => {
  beforeEach(() => {
    runtimeMock.value = createPlaybackRuntimeMock();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
  });

  it("renders the Android-inspired desktop control rail", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      seekFlash: { side: "right", label: "+10s", key: 1 },
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("button", { name: "Danh sách tập" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Toàn màn hình" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tắt đèn" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua lùi 10 giây" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Tua tới 10 giây" })).toBeTruthy();
    expect(screen.getByLabelText("Thanh tua video").className).toContain("cp-player-progress-desktop-modern");
    expect(screen.getByText("Phim A")).toBeTruthy();
    expect(screen.queryByText("+10s")).toBeNull();
  });

  it("marks the desktop player layout with resize-stable workspace classes", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(container.querySelector(".cp-player-page--desktop")).toBeTruthy();
    expect(container.querySelector(".cp-player-layout--desktop")).toBeTruthy();
    expect(container.querySelector(".cp-player-main--desktop")).toBeTruthy();
  });

  it("keeps the desktop video element stable when the source changes", () => {
    const playerRoute = "/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP";
    const { rerender } = render(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );
    const initialVideo = document.querySelector("video");

    runtimeMock.value = createPlaybackRuntimeMock({
      resolvedM3u8Url: "https://stream.example/tap-3.m3u8",
    });
    rerender(
      <MemoryRouter initialEntries={[playerRoute]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(document.querySelector("video")).toBe(initialVideo);
  });

  it("keeps desktop player actions inside the player card without metadata chips or home shortcut", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    const card = container.querySelector(".cp-player-desktop-header");
    expect(card).toBeTruthy();
    expect(card?.querySelector(".cp-player-desktop-actionbar")).toBeTruthy();
    expect(screen.queryByText("Server: VIP")).toBeNull();
    expect(screen.queryByText("Nguồn phát: M3U8")).toBeNull();
    expect(screen.queryByText("Chất lượng: auto")).toBeNull();
    expect(screen.queryByText("Tiến trình: 10%")).toBeNull();
    expect(screen.queryByRole("link", { name: "Về trang chủ" })).toBeNull();
  });

  it("does not derive desktop theme colors from the route poster", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&posterUrl=https%3A%2F%2Fimg.example%2Fposter.jpg&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    const page = container.querySelector(".cp-player-page--desktop") as HTMLElement | null;
    expect(page).toBeTruthy();
    expect(page?.style.getPropertyValue("--cp-player-page-poster")).toBe("");
    expect(page?.style.getPropertyValue("--cp-player-poster-accent")).toBe("");
    expect(page?.style.getPropertyValue("--cp-player-poster-rgb")).toBe("");
    expect(container.querySelector(".cp-player-page--poster-theme")).toBeNull();
  });

  it("resyncs the desktop player viewport when the app window is resized", () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    fireEvent(window, new Event("resize"));

    expect(runtimeMock.value?.actions.syncPlayerViewport).toHaveBeenCalledTimes(1);
  });

  it("keeps the desktop options panel focused on episode, server, and quality controls", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      sidebarOpen: true,
      qualityOptions: [
        { height: 720, bitrate: 2_000_000 },
        { height: 1080, bitrate: 4_000_000 },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Chọn tập / Server / Chất lượng")).toBeTruthy();
    expect(document.querySelector(".cp-player-options-card")).toBeTruthy();
    expect(document.querySelector(".cp-player-options-card__header")).toBeTruthy();
    expect(document.querySelector(".cp-player-quality-row")).toBeTruthy();
    expect(screen.queryByText("Đang phát")).toBeNull();
  });

  it("lets the user switch the current episode to embed when both sources exist", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      sidebarOpen: true,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8&embedUrl=https://embed.example/2"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Embed" }));

    expect(runtimeMock.value?.actions.onChangeSourcePreference).toHaveBeenCalledWith("embed");
  });

  it("hides transient desktop playback recovery messages without hiding real errors", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      playerError: "Đường truyền tạm chậm, đang thử khôi phục phát.",
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.queryByText("Đường truyền tạm chậm, đang thử khôi phục phát.")).toBeNull();

    runtimeMock.value = createPlaybackRuntimeMock({
      playerError: "Lỗi phát video: nguồn không còn khả dụng.",
    });

    rerender(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Lỗi phát video: nguồn không còn khả dụng.")).toBeTruthy();
  });

  it("routes hover boundary events into the runtime handlers", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    const stage = container.querySelector(".cp-player-stage");
    expect(stage).toBeTruthy();

    fireEvent.mouseEnter(stage!);
    fireEvent.mouseLeave(stage!);

    expect(runtimeMock.value?.actions.handlePlayerPointerEnter).toHaveBeenCalledTimes(1);
    expect(runtimeMock.value?.actions.handlePlayerPointerLeave).toHaveBeenCalledTimes(1);
  });

  it("collapses surrounding desktop chrome when lights-off is active", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isLightsOff: true,
      sidebarOpen: true,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.queryByText("Player")).toBeNull();
    expect(screen.queryByText("Quay lại chi tiết phim")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Tùy chọn phát" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Danh sách tập" }));
    expect(screen.getByRole("dialog", { name: "Tùy chọn phát" })).toBeTruthy();
  });

  it("centers the desktop theater player without the header chrome", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isTheaterMode: true,
      sidebarOpen: true,
      autoplayCountdown: 5,
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.queryByText("Player")).toBeNull();
    expect(screen.queryByText("Quay lại chi tiết phim")).toBeNull();
    expect(container.querySelector(".cp-player-page-theater")).toBeTruthy();
    expect(container.querySelector(".cp-player-layout--theater-focus")).toBeTruthy();
    expect(container.querySelector(".cp-player-main--theater-focus")).toBeTruthy();
    expect(container.querySelector(".cp-player-sidebar")).toBeNull();
    expect(container.querySelector(".cp-player-desktop-actionbar")).toBeNull();
    expect(screen.queryByText(/Phát tập tiếp theo trong/)).toBeNull();
  });

  it("toggles lights-off from the desktop control rail", () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Tắt đèn" }));

    expect(runtimeMock.value?.actions.setSidebarOpen).toHaveBeenCalledWith(false);
    expect(runtimeMock.value?.actions.setIsLightsOff).toHaveBeenCalledTimes(1);
  });

  it("switches to the next episode immediately from the desktop overlay", () => {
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

  it("hides the desktop next episode shortcut until autoplay countdown starts", () => {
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

  it.each([
    ["theater", { isTheaterMode: true }],
    ["fullscreen", { isFullscreen: true }],
  ])("opens the episode list over the video in %s mode", (_mode, flags) => {
    runtimeMock.value = createPlaybackRuntimeMock({ ...flags, sidebarOpen: true });
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.queryByRole("dialog", { name: "Tùy chọn phát" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Danh sách tập" }));
    expect(screen.getByRole("dialog", { name: "Tùy chọn phát" })).toBeTruthy();

    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Tùy chọn phát" })).toBeNull();
  });

  it("keeps back, episode list and exit controls when an expanded player falls back to embed", () => {
    runtimeMock.value = createPlaybackRuntimeMock({
      isTheaterMode: true,
      playerKind: "embed",
      resolvedM3u8Url: "",
      resolvedEmbedUrl: "https://embed.example/2",
    });
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: "Quay lại phim" }).getAttribute("href")).toBe("/phim/phim-a");
    fireEvent.click(screen.getByRole("button", { name: "Danh sách tập" }));
    expect(screen.getByRole("dialog", { name: "Tùy chọn phát" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thu nhỏ player" }));
    expect(runtimeMock.value?.actions.setIsTheaterMode).toHaveBeenCalledTimes(1);
  });
});
