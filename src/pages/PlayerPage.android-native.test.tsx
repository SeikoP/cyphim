// @vitest-environment jsdom

import { MemoryRouter, useLocation } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtimeMock = vi.hoisted(() => ({
  launchNativePlayer: vi.fn(),
  recordWatchProgress: vi.fn(),
  createWatchProgressSessionId: vi.fn(() => "native-session-test"),
  clearActiveWatchProgressSession: vi.fn(),
  upsertContinueWatching: vi.fn(),
  playback: null as null | ReturnType<typeof createPlaybackRuntimeMock>,
}));

function createPlaybackRuntimeMock() {
  return {
    state: {
      startupIssue: null as null | "resume-timeout",
      playerError: null,
      resolvedEmbedUrl: "https://embed.example/tap-4",
      resolvedM3u8Url: "https://stream.example/tap-4.m3u8",
      resolvedMpegtsUrl: "",
      resolvedMediaUrl: "",
      isResolvingSource: false,
      episodeMetadataStatus: "ready",
      resumeResolutionStatus: "ready",
      effectiveResumeAt: 0,
      availableServers: [
        {
          name: "VIP",
          items: [
            { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
            { name: "Tập 4", slug: "tap-4", link_embed: "https://embed.example/4", link_m3u8: "https://stream.example/4.m3u8" },
          ],
        },
      ],
      resolvedServerName: "VIP",
      autoplayCountdown: 0,
      nextEpisode: null,
      playerKind: "hls",
      playbackSurface: "native",
      qualityOptions: [],
      selectedQualityLevel: -1,
      sidebarOpen: false,
      isTheaterMode: true,
      isLightsOff: false,
      isFullscreen: false,
      fullscreenOrientationMode: "portrait",
      playerAspectMode: "contain",
      controlsVisible: true,
      isPlayerLocked: false,
      isPlaying: false,
      playbackTime: 0,
      playbackDuration: 0,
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
        { name: "Tập 4", slug: "tap-4", link_embed: "https://embed.example/4", link_m3u8: "https://stream.example/4.m3u8" },
      ],
    },
    currentQualityLabel: "auto",
    currentSourceLabel: "M3U8",
    progressPercent: 0,
    progressTrackStyle: { background: "transparent" },
    playbackDurationLabel: "0:00",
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
    launchNativePlayer: runtimeMock.launchNativePlayer,
    startOfflineDownload: vi.fn(),
    openOfflineItemExternallyById: vi.fn(),
    openOfflineItemInNativePlayerById: vi.fn(),
  },
}));

vi.mock("../services/cloud", () => ({
  createWatchProgressSessionId: runtimeMock.createWatchProgressSessionId,
  clearActiveWatchProgressSession: runtimeMock.clearActiveWatchProgressSession,
  recordWatchProgress: runtimeMock.recordWatchProgress,
}));

vi.mock("../services/library", () => ({
  upsertContinueWatching: runtimeMock.upsertContinueWatching,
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
  usePlaybackRuntime: () => runtimeMock.playback,
}));

import { PlayerPage } from "./PlayerPage";

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
}

describe("PlayerPage Android native playback", () => {
  beforeEach(() => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.launchNativePlayer.mockReset();
    runtimeMock.recordWatchProgress.mockReset();
    runtimeMock.recordWatchProgress.mockResolvedValue(undefined);
    runtimeMock.createWatchProgressSessionId.mockClear();
    runtimeMock.createWatchProgressSessionId.mockReturnValue("native-session-test");
    runtimeMock.clearActiveWatchProgressSession.mockReset();
    runtimeMock.upsertContinueWatching.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not mount the WebView video surface for Android direct playback", async () => {
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 12,
      duration: 100,
      ended: false,
      requestedAction: null,
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Đang mở trình phát Android")).toBeTruthy();
    expect(document.querySelector("video")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    await waitFor(() => expect(runtimeMock.launchNativePlayer).toHaveBeenCalledTimes(1));
    expect(runtimeMock.launchNativePlayer).toHaveBeenCalledWith(
      expect.objectContaining({
        episodes: [
          expect.objectContaining({ episodeName: "Tập 1", episodeSlug: "tap-1" }),
          expect.objectContaining({ episodeName: "Tập 4", episodeSlug: "tap-4" }),
        ],
        currentEpisodeIndex: 1,
      }),
      expect.any(Object),
    );
  });

  it("waits for episode metadata before auto-launching native playback from resume routes", () => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.playback.state.episodeMetadataStatus = "loading";
    runtimeMock.playback.state.availableServers = [];
    runtimeMock.playback.currentServer = undefined as unknown as ReturnType<typeof createPlaybackRuntimeMock>["currentServer"];
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 12,
      duration: 100,
      ended: false,
      requestedAction: null,
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4&resumeAt=42"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Đang tải danh sách tập để mở trình phát Android đầy đủ.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Đang tải tập..." }) as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector("video")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
    expect(runtimeMock.launchNativePlayer).not.toHaveBeenCalled();
  });

  it("waits for resume resolution before auto-launching native playback", () => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.playback.state.resumeResolutionStatus = "pending";
    runtimeMock.playback.state.effectiveResumeAt = 420;
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 12,
      duration: 100,
      ended: false,
      requestedAction: null,
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Đang khôi phục vị trí xem gần nhất.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Đang khôi phục..." }) as HTMLButtonElement).disabled).toBe(true);
    expect(runtimeMock.launchNativePlayer).not.toHaveBeenCalled();
  });

  it("passes the resolved resume position to Android native playback", async () => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.playback.state.effectiveResumeAt = 420;
    runtimeMock.playback.state.playbackTime = 0;
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 430,
      duration: 1200,
      ended: false,
      requestedAction: null,
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(runtimeMock.launchNativePlayer).toHaveBeenCalledTimes(1));
    expect(runtimeMock.launchNativePlayer).toHaveBeenCalledWith(
      expect.objectContaining({ resumeAt: 420 }),
      expect.any(Object),
    );
  });

  it("persists native checkpoints with the launched episode metadata", async () => {
    runtimeMock.launchNativePlayer.mockImplementation(async (_request, options) => {
      options?.onProgress?.({
        position: 42,
        duration: 1200,
        ended: false,
        isPlaying: true,
        reason: "progress",
      });
      return {
        status: "close",
        position: 45,
        duration: 1200,
        ended: false,
        requestedAction: null,
        error: null,
      };
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(runtimeMock.upsertContinueWatching).toHaveBeenCalledWith(
        expect.objectContaining({
          movieSlug: "phim-a",
          episodeName: "Tập 4",
          episodeSlug: "tap-4",
          currentTime: 42,
          m3u8Url: "https://stream.example/tap-4.m3u8",
        }),
        expect.any(Object),
      );
    });
  });

  it("forces a cloud flush when the Android native player pauses after a recent checkpoint", async () => {
    runtimeMock.launchNativePlayer.mockImplementation(async (_request, options) => {
      options?.onProgress?.({
        position: 42,
        duration: 1200,
        ended: false,
        isPlaying: true,
        reason: "progress",
      });
      options?.onProgress?.({
        position: 45,
        duration: 1200,
        ended: false,
        isPlaying: false,
        reason: "pause",
      });
      return {
        status: "close",
        position: 46,
        duration: 1200,
        ended: false,
        requestedAction: null,
        error: null,
      };
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(runtimeMock.recordWatchProgress.mock.calls.some(([item, options]) => (
        item.currentTime === 45 &&
        item.resumeTime === 45 &&
        options?.forceCloud === true &&
        options?.forceKeep === true &&
        options?.sessionId === "native-session-test"
      ))).toBe(true);
    });
  });

  it("keeps the known native duration when the final close result reports zero duration", async () => {
    runtimeMock.launchNativePlayer.mockImplementation(async (_request, options) => {
      options?.onProgress?.({
        position: 760,
        duration: 1200,
        ended: false,
        isPlaying: true,
        reason: "progress",
      });
      return {
        status: "close",
        position: 780,
        duration: 0,
        ended: false,
        requestedAction: null,
        error: null,
      };
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(runtimeMock.recordWatchProgress).toHaveBeenCalledWith(
        expect.objectContaining({
          currentTime: 780,
          resumeTime: 780,
          duration: 1200,
        }),
        { forceCloud: true, forceKeep: true, sessionId: "native-session-test" },
      );
    });
  });

  it("reuses the last native checkpoint when the final close result reports zero progress", async () => {
    runtimeMock.launchNativePlayer.mockImplementation(async (_request, options) => {
      options?.onProgress?.({
        position: 240,
        duration: 1200,
        ended: false,
        isPlaying: true,
        reason: "progress",
      });
      return {
        status: "close",
        position: 0,
        duration: 0,
        ended: false,
        requestedAction: null,
        error: null,
      };
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(runtimeMock.recordWatchProgress).toHaveBeenCalledWith(
        expect.objectContaining({
          currentTime: 240,
          resumeTime: 240,
          duration: 1200,
        }),
        { forceCloud: true, forceKeep: true, sessionId: "native-session-test" },
      );
    });
  });

  it("waits for the final native close checkpoint to reach cloud before clearing the native state", async () => {
    let resolveCloudWrite: () => void = () => {};
    runtimeMock.recordWatchProgress.mockImplementationOnce(() => new Promise<void>((resolve) => {
      resolveCloudWrite = resolve;
    }));
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 780,
      duration: 1800,
      ended: false,
      requestedAction: null,
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(runtimeMock.recordWatchProgress).toHaveBeenCalledWith(
        expect.objectContaining({
          movieSlug: "phim-a",
          episodeName: "Tập 4",
          episodeSlug: "tap-4",
          currentTime: 780,
          resumeTime: 780,
        }),
        { forceCloud: true, forceKeep: true, sessionId: "native-session-test", allowProgressReset: true },
      );
    });
    expect(screen.queryByText("Đã đóng trình phát Android.")).toBeNull();

    await act(async () => {
      resolveCloudWrite();
    });

    expect(await screen.findByText("Đã đóng trình phát Android.")).toBeTruthy();
  });

  it("shows pending sync state when the final native close checkpoint cannot reach cloud", async () => {
    runtimeMock.recordWatchProgress.mockRejectedValueOnce(new Error("offline"));
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 780,
      duration: 1800,
      ended: false,
      requestedAction: null,
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Đã lưu tiến độ trên máy. Cloud sẽ đồng bộ lại khi kết nối ổn định.")).toBeTruthy();
    expect(runtimeMock.recordWatchProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 780,
        resumeTime: 780,
      }),
      { forceCloud: true, forceKeep: true, sessionId: "native-session-test", allowProgressReset: true },
    );
  });


  it("force-saves the previous native episode before selecting another episode", async () => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.playback.state.resolvedEmbedUrl = "https://embed.example/tap-1";
    runtimeMock.playback.state.resolvedM3u8Url = "https://stream.example/tap-1.m3u8";
    runtimeMock.playback.state.availableServers = [
      {
        name: "VIP",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
          { name: "Tập 3", slug: "tap-3", link_embed: "https://embed.example/3", link_m3u8: "https://stream.example/3.m3u8" },
        ],
      },
    ];
    runtimeMock.playback.currentServer = {
      name: "VIP",
      items: [
        { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
        { name: "Tập 3", slug: "tap-3", link_embed: "https://embed.example/3", link_m3u8: "https://stream.example/3.m3u8" },
      ],
    };
    runtimeMock.launchNativePlayer.mockImplementation(async (_request, options) => {
      options?.onProgress?.({
        position: 88,
        duration: 1200,
        ended: false,
        isPlaying: false,
        reason: "close",
      });
      return {
        status: "close",
        position: 88,
        duration: 1200,
        ended: false,
        requestedAction: "episode:1",
        error: null,
      };
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%201&episodeSlug=tap-1&serverName=VIP&m3u8Url=https://stream.example/tap-1.m3u8&embedUrl=https://embed.example/tap-1"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(runtimeMock.playback?.actions.jumpToEpisode).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Tập 3", slug: "tap-3" }),
        "VIP",
      );
    });
    expect(runtimeMock.recordWatchProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        movieSlug: "phim-a",
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        currentTime: 88,
        resumeTime: 88,
        duration: 1200,
      }),
      { forceCloud: true, forceKeep: true, sessionId: "native-session-test", allowProgressReset: true },
    );
    expect(runtimeMock.clearActiveWatchProgressSession).toHaveBeenCalledWith("native-session-test");
  });

  it("switches Android native episodes even when the final cloud write is still pending", async () => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.playback.state.resolvedEmbedUrl = "https://embed.example/tap-1";
    runtimeMock.playback.state.resolvedM3u8Url = "https://stream.example/tap-1.m3u8";
    runtimeMock.playback.state.availableServers = [
      {
        name: "VIP",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
          { name: "Tập 3", slug: "tap-3", link_embed: "https://embed.example/3", link_m3u8: "https://stream.example/3.m3u8" },
        ],
      },
    ];
    runtimeMock.playback.currentServer = {
      name: "VIP",
      items: [
        { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "https://stream.example/1.m3u8" },
        { name: "Tập 3", slug: "tap-3", link_embed: "https://embed.example/3", link_m3u8: "https://stream.example/3.m3u8" },
      ],
    };
    runtimeMock.recordWatchProgress.mockImplementationOnce(() => new Promise<void>(() => {}));
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 88,
      duration: 1200,
      ended: false,
      requestedAction: "episode:1",
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%201&episodeSlug=tap-1&serverName=VIP&m3u8Url=https://stream.example/tap-1.m3u8&embedUrl=https://embed.example/tap-1"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(runtimeMock.playback?.actions.jumpToEpisode).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Tập 3", slug: "tap-3" }),
        "VIP",
      );
    });
    expect(runtimeMock.upsertContinueWatching).toHaveBeenCalledWith(
      expect.objectContaining({
        movieSlug: "phim-a",
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        currentTime: 88,
        resumeTime: 88,
        duration: 1200,
      }),
      expect.objectContaining({ forceKeep: true }),
    );
  });

  it("keeps the native retry UI after a native launch failure instead of falling back to WebView", async () => {
    runtimeMock.launchNativePlayer.mockRejectedValue(new Error("Native failed"));

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Native failed")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mở trình phát" })).toBeTruthy();
    expect(document.querySelector("video")).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("recovers the Android native launch UI when the native activity finishes without resolving", async () => {
    vi.useFakeTimers();
    runtimeMock.launchNativePlayer.mockImplementation(() => new Promise(() => {}));

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect((screen.getByRole("button", { name: "Đang mở..." }) as HTMLButtonElement).disabled).toBe(true);

    act(() => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(5100);
    });

    expect(screen.getByText("Trình phát Android đã đóng mà không trả kết quả. Bạn có thể mở lại.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Mở trình phát" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("force-saves the latest native checkpoint when the native close result stalls", async () => {
    vi.useFakeTimers();
    runtimeMock.launchNativePlayer.mockImplementation((_request, options) => {
      options?.onProgress?.({
        position: 95,
        duration: 1200,
        ended: false,
        isPlaying: true,
        reason: "progress",
      });
      return new Promise(() => {});
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(runtimeMock.recordWatchProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        movieSlug: "phim-a",
        episodeName: "Tập 4",
        episodeSlug: "tap-4",
        currentTime: 95,
        resumeTime: 95,
        duration: 1200,
      }),
      expect.any(Object),
    );
    runtimeMock.recordWatchProgress.mockClear();

    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(5100);
    });

    expect(screen.getByText("Đã lưu vị trí gần nhất từ trình phát Android. Bạn có thể mở lại.")).toBeTruthy();
    expect(runtimeMock.recordWatchProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        currentTime: 95,
        resumeTime: 95,
        duration: 1200,
      }),
      { forceCloud: true, forceKeep: true, sessionId: "native-session-test" },
    );
  });

  it("starts a fresh Android native launch when retrying after a stalled close result", async () => {
    vi.useFakeTimers();
    runtimeMock.launchNativePlayer
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce({
        status: "close",
        position: 55,
        duration: 1200,
        ended: false,
        requestedAction: null,
        error: null,
      });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(5100);
    });

    fireEvent.click(screen.getByRole("button", { name: "Mở trình phát" }));

    expect(runtimeMock.launchNativePlayer).toHaveBeenCalledTimes(2);
    expect(runtimeMock.launchNativePlayer.mock.calls[1]?.[1]).toEqual(expect.objectContaining({
      replaceExisting: true,
    }));
  });

  it("shows resume recovery actions and blocks Android auto-launch while resume is stuck", async () => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.playback.state.startupIssue = "resume-timeout";
    runtimeMock.launchNativePlayer.mockResolvedValue({
      status: "close",
      position: 12,
      duration: 100,
      ended: false,
      requestedAction: null,
      error: null,
    });

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4&resumeAt=420&resumeMode=force"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(screen.getByText("Khôi phục vị trí xem bị kẹt.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Phát từ đầu" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thử nạp lại" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mở trang chi tiết" }).getAttribute("href")).toBe("/phim/phim-a");
    expect((screen.getByRole("button", { name: "Cần xử lý resume" }) as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(runtimeMock.launchNativePlayer).not.toHaveBeenCalled());
  });

  it("rewrites the route when restarting from the beginning or retrying a stuck resume", async () => {
    runtimeMock.playback = createPlaybackRuntimeMock();
    runtimeMock.playback.state.startupIssue = "resume-timeout";

    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%204&episodeSlug=tap-4&serverName=VIP&m3u8Url=https://stream.example/tap-4.m3u8&embedUrl=https://embed.example/tap-4&resumeAt=420&resumeMode=force&completed=1"]}>
        <PlayerPage />
        <LocationProbe />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Phát từ đầu" }));
    await waitFor(() => {
      const search = screen.getByTestId("location-search").textContent || "";
      const params = new URLSearchParams(search);
      expect(params.get("resumeAt")).toBe("0");
      expect(params.get("resumeMode")).toBeNull();
      expect(params.get("completed")).toBeNull();
      expect(params.get("retryAt")).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: "Thử nạp lại" }));
    await waitFor(() => {
      const search = screen.getByTestId("location-search").textContent || "";
      const params = new URLSearchParams(search);
      expect(params.get("retryAt")).toEqual(expect.any(String));
    });
  });
});
