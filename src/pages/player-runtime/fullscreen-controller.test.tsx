// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlaybackPlatformProfile, PlaybackRuntimeState } from "./types";

const playbackMock = vi.hoisted(() => ({
  tryEnterPlayerFullscreen: vi.fn(),
}));

const runtimeMock = vi.hoisted(() => ({
  mediaRuntime: {
    setPlayerOrientation: vi.fn(async () => {}),
    setPlayerImmersiveMode: vi.fn(async () => {}),
  },
}));

vi.mock("../player-playback", () => playbackMock);
vi.mock("../../runtime", () => runtimeMock);

import { useFullscreenController } from "./fullscreen-controller";

function createRuntimeState(overrides: Partial<PlaybackRuntimeState> = {}): PlaybackRuntimeState {
  return {
    phase: "playing",
    startupIssue: null,
    playerError: null,
    resolvedEmbedUrl: "",
    resolvedM3u8Url: "https://stream.example/current.m3u8",
    resolvedMpegtsUrl: "",
    resolvedMediaUrl: "",
    isResolvingSource: false,
    episodeMetadataStatus: "ready",
    resumeResolutionStatus: "ready",
    effectiveResumeAt: 0,
    availableServers: [],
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
    isFullscreen: true,
    fullscreenOrientationMode: "landscape",
    isAutoRotateEnabled: false,
    playerAspectMode: "contain",
    controlsVisible: false,
    isPointerInsidePlayer: false,
    isPlayerLocked: false,
    isCompactControlMenuOpen: false,
    isPlaying: true,
    playbackTime: 42,
    playbackDuration: 120,
    isSeekingSlider: false,
    brightnessLevel: 1,
    sleepTimerMinutes: 0,
    sleepTimerRemainingSeconds: 0,
    gestureHud: null,
    seekFlash: null,
    ...overrides,
  };
}

function createPlatformProfile(): PlaybackPlatformProfile {
  return {
    platformTarget: "android",
    startupTimeoutMs: 3000,
    startupRetryIntervalMs: 120,
    startupRetryAttempts: 3,
    autoHideDelayMs: 1800,
    defaultAspectMode: "contain",
    fullscreenAspectModeLandscape: "contain",
    fullscreenAspectModePortrait: "cover",
    initialSidebarOpen: false,
    theaterModeDefault: false,
    allowVideoFullscreenFallback: true,
    compactUi: true,
    showCenterTransportWhilePlaying: true,
  };
}

describe("useFullscreenController", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    playbackMock.tryEnterPlayerFullscreen.mockResolvedValue("element");
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      get: () => null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("re-enters Android fullscreen after a source switch without requiring an episode route change", async () => {
    const container = document.createElement("div");
    const video = document.createElement("video");
    const state = createRuntimeState();
    const stateRef = { current: state };

    const { result } = renderHook(() => useFullscreenController({
      playerContainerRef: { current: container },
      videoRef: { current: video },
      state,
      stateRef,
      isAndroidCompact: true,
      platformProfile: createPlatformProfile(),
      setSessionState: vi.fn(),
      syncPlayerViewport: vi.fn(),
      revealControls: vi.fn(),
      routeEpisodeName: "Tập 1",
      routeEpisodeSlug: "tap-1",
    }));

    act(() => {
      result.current.scheduleFullscreenReentry();
    });

    expect(playbackMock.tryEnterPlayerFullscreen).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(130);
    });

    expect(playbackMock.tryEnterPlayerFullscreen).toHaveBeenCalledWith({
      element: container,
      video,
      allowVideoFallback: true,
    });
  });

  it("preserves Android fullscreen when a pending source switch emits fullscreenchange", () => {
    const container = document.createElement("div");
    const video = document.createElement("video");
    const state = createRuntimeState();
    const stateRef = { current: state };
    const setSessionState = vi.fn();

    const { result } = renderHook(() => useFullscreenController({
      playerContainerRef: { current: container },
      videoRef: { current: video },
      state,
      stateRef,
      isAndroidCompact: true,
      platformProfile: createPlatformProfile(),
      setSessionState,
      syncPlayerViewport: vi.fn(),
      revealControls: vi.fn(),
      routeEpisodeName: "Tập 1",
      routeEpisodeSlug: "tap-1",
    }));

    act(() => {
      result.current.scheduleFullscreenReentry();
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    expect(setSessionState).toHaveBeenCalledWith(expect.objectContaining({
      isFullscreen: true,
      fullscreenOrientationMode: "landscape",
    }));
    expect(setSessionState).not.toHaveBeenCalledWith(expect.objectContaining({ isFullscreen: false }));
  });

  it("exits Android fullscreen when fullscreenchange occurs without a pending source switch", () => {
    const state = createRuntimeState();
    const stateRef = { current: state };
    const setSessionState = vi.fn();

    renderHook(() => useFullscreenController({
      playerContainerRef: { current: document.createElement("div") },
      videoRef: { current: document.createElement("video") },
      state,
      stateRef,
      isAndroidCompact: true,
      platformProfile: createPlatformProfile(),
      setSessionState,
      syncPlayerViewport: vi.fn(),
      revealControls: vi.fn(),
      routeEpisodeName: "Tập 1",
      routeEpisodeSlug: "tap-1",
    }));

    act(() => {
      document.dispatchEvent(new Event("fullscreenchange"));
    });

    expect(setSessionState).toHaveBeenCalledWith(expect.objectContaining({
      isFullscreen: false,
      fullscreenOrientationMode: "portrait",
    }));
  });

  it("locks Android back to portrait whenever fullscreen exits", async () => {
    const state = createRuntimeState();
    const stateRef = { current: state };

    const { result } = renderHook(() => useFullscreenController({
      playerContainerRef: { current: document.createElement("div") },
      videoRef: { current: document.createElement("video") },
      state,
      stateRef,
      isAndroidCompact: true,
      platformProfile: createPlatformProfile(),
      setSessionState: vi.fn(),
      syncPlayerViewport: vi.fn(),
      revealControls: vi.fn(),
      routeEpisodeName: "Tập 1",
      routeEpisodeSlug: "tap-1",
    }));

    await act(async () => {
      await result.current.exitPlayerFullscreen();
    });

    expect(runtimeMock.mediaRuntime.setPlayerOrientation).toHaveBeenCalledWith("portrait");
  });

  it("handles the native Android fullscreen-back event without using browser history", async () => {
    const state = createRuntimeState();
    const stateRef = { current: state };

    renderHook(() => useFullscreenController({
      playerContainerRef: { current: document.createElement("div") },
      videoRef: { current: document.createElement("video") },
      state,
      stateRef,
      isAndroidCompact: true,
      platformProfile: createPlatformProfile(),
      setSessionState: vi.fn(),
      syncPlayerViewport: vi.fn(),
      revealControls: vi.fn(),
      routeEpisodeName: "Tập 1",
      routeEpisodeSlug: "tap-1",
    }));

    await act(async () => {
      window.dispatchEvent(new Event("cp:android-fullscreen-back"));
    });

    expect(runtimeMock.mediaRuntime.setPlayerOrientation).toHaveBeenCalledWith("portrait");
  });
});
