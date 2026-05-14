// @vitest-environment jsdom

import { MemoryRouter } from "react-router-dom";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtimeState = vi.hoisted(() => ({
  launchNativePlayer: vi.fn(),
  resetNativeProgressTrackingState: vi.fn(),
  clearNativeProgressSession: vi.fn(),
}));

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
    launchNativePlayer: runtimeState.launchNativePlayer,
    startOfflineDownload: vi.fn(),
    openOfflineItemExternallyById: vi.fn(),
  },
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

vi.mock("../services/watch-progress", () => ({
  createWatchProgressWriterSessionId: () => "native-session",
}));

vi.mock("./player-runtime/native-progress", () => ({
  createNativeProgressTrackingState: () => ({
    checkpointState: { lastLocalPosition: 0 },
    lastKnownDuration: 0,
    lastCheckpoint: { position: 180, duration: 1200 },
  }),
  clearNativeProgressSession: runtimeState.clearNativeProgressSession,
  resetNativeProgressTrackingState: runtimeState.resetNativeProgressTrackingState,
  persistNativePlaybackProgress: vi.fn(async () => ({
    savedLocal: true,
    attemptedCloud: true,
    cloudSynced: false,
  })),
}));

vi.mock("./player-runtime/usePlaybackRuntime", () => ({
  usePlaybackRuntime: () => ({
    state: {
      startupIssue: null,
      playerError: null,
      resolvedEmbedUrl: "",
      resolvedM3u8Url: "https://stream.example/tap-2.m3u8",
      resolvedMpegtsUrl: "",
      resolvedMediaUrl: "",
      isResolvingSource: false,
      episodeMetadataStatus: "ready",
      resumeResolutionStatus: "ready",
      effectiveResumeAt: 180,
      availableServers: [
        {
          name: "VIP",
          items: [
            { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/tap-1.m3u8" },
            { name: "Tập 2", slug: "tap-2", link_m3u8: "https://stream.example/tap-2.m3u8" },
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
      isTheaterMode: true,
      isLightsOff: false,
      isFullscreen: false,
      fullscreenOrientationMode: "landscape",
      isAutoRotateEnabled: false,
      playerAspectMode: "contain",
      controlsVisible: true,
      isPointerInsidePlayer: false,
      isPlayerLocked: false,
      isCompactControlMenuOpen: false,
      isPlaying: true,
      playbackTime: 180,
      playbackDuration: 1200,
      isSeekingSlider: false,
      brightnessLevel: 1,
      sleepTimerMinutes: 0,
      sleepTimerRemainingSeconds: 0,
      gestureHud: null,
      seekFlash: null,
    },
    playerContainerRef: { current: null },
    videoRef: { current: null },
    currentServer: {
      name: "VIP",
      items: [
        { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/tap-1.m3u8" },
        { name: "Tập 2", slug: "tap-2", link_m3u8: "https://stream.example/tap-2.m3u8" },
      ],
    },
    currentQualityLabel: "auto",
    currentSourceLabel: "M3U8",
    progressPercent: 15,
    progressTrackStyle: { background: "transparent" },
    playbackDurationLabel: "20:00",
    autoplayProgressPercent: 0,
    compactOptionsLabel: "Tùy chọn phát",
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
  }),
}));

import { PlayerPage } from "./PlayerPage";

describe("PlayerPage Android native recovery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    runtimeState.launchNativePlayer.mockReset();
    runtimeState.launchNativePlayer.mockReturnValue(new Promise(() => {}));
    runtimeState.resetNativeProgressTrackingState.mockReset();
    runtimeState.clearNativeProgressSession.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not clear native progress state while waiting for a delayed native result", async () => {
    render(
      <MemoryRouter initialEntries={["/player?movieSlug=phim-a&movieName=Phim%20A&episodeName=T%E1%BA%ADp%202&episodeSlug=tap-2&serverName=VIP&m3u8Url=https://stream.example/tap-2.m3u8"]}>
        <PlayerPage />
      </MemoryRouter>
    );

    expect(runtimeState.launchNativePlayer).toHaveBeenCalledTimes(1);
    runtimeState.resetNativeProgressTrackingState.mockClear();
    runtimeState.clearNativeProgressSession.mockClear();

    act(() => {
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(1500);
    });

    expect(screen.getByText("Trình phát Android đã đóng mà không trả kết quả. Bạn có thể mở lại.")).toBeTruthy();
    expect(runtimeState.resetNativeProgressTrackingState).not.toHaveBeenCalled();
    expect(runtimeState.clearNativeProgressSession).not.toHaveBeenCalled();
  });
});
