// @vitest-environment jsdom

import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePlaybackRecoveryController } from "./playback-recovery-controller";
import type { PlaybackRuntimeState, PlayerServer } from "./types";
import type { PlaybackRouteState } from "./utils";

const currentEpisode = {
  name: "Tập 4",
  slug: "tap-4",
  link_m3u8: "https://stream.example/current.m3u8",
  link_embed: "https://embed.example/current",
};

const alternativeEpisode = {
  name: "Tập 4",
  slug: "tap-4",
  link_m3u8: "https://stream.example/backup.m3u8",
  link_embed: "https://embed.example/backup",
};

function createRouteState(overrides: Partial<PlaybackRouteState> = {}): PlaybackRouteState {
  return {
    embedUrl: "",
    m3u8Url: currentEpisode.link_m3u8,
    mpegtsUrl: "",
    mediaUrl: "",
    sourcePreference: "direct",
    resumeAt: 180,
    movieSlug: "phim-a",
    movieName: "Phim A",
    posterUrl: "",
    thumbUrl: "",
    originName: "",
    year: 2024,
    currentEpisode: "",
    episodeCurrent: "",
    episodeName: currentEpisode.name,
    episodeSlug: currentEpisode.slug,
    serverName: "VIP 1",
    completedResume: false,
    forceResume: true,
    origin: null,
    ...overrides,
  };
}

function createRuntimeState(availableServers: PlayerServer[], overrides: Partial<PlaybackRuntimeState> = {}): PlaybackRuntimeState {
  return {
    phase: "failed",
    startupIssue: null,
    playerError: null,
    resolvedEmbedUrl: currentEpisode.link_embed,
    resolvedM3u8Url: currentEpisode.link_m3u8,
    resolvedMpegtsUrl: "",
    resolvedMediaUrl: "",
    isResolvingSource: false,
    episodeMetadataStatus: "ready",
    resumeResolutionStatus: "ready",
    effectiveResumeAt: 240,
    availableServers,
    resolvedServerName: "VIP 1",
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
    isCompactControlMenuOpen: false,
    isPlaying: false,
    playbackTime: 245,
    playbackDuration: 0,
    isSeekingSlider: false,
    brightnessLevel: 1,
    sleepTimerMinutes: 0,
    sleepTimerRemainingSeconds: 0,
    gestureHud: null,
    seekFlash: null,
    ...overrides,
  };
}

describe("playback recovery controller", () => {
  it("keeps the latest resume checkpoint when falling back to another HLS server", () => {
    const availableServers: PlayerServer[] = [
      { name: "VIP 1", items: [currentEpisode] },
      { name: "VIP 2", items: [alternativeEpisode] },
    ];
    const jumpToEpisode = vi.fn();
    const setSessionState = vi.fn();

    const { result } = renderHook(() => usePlaybackRecoveryController({
      recoveryKey: "phim-a::tap-4::VIP 1",
      routeState: createRouteState(),
      state: createRuntimeState(availableServers),
      switchedServerKeysRef: { current: new Set<string>() },
      setSessionState,
      jumpToEpisode,
    }));

    expect(result.current.switchToAlternativeHls("Nguồn M3U8 lỗi")).toBe(true);
    expect(jumpToEpisode).toHaveBeenCalledWith(
      alternativeEpisode,
      "VIP 2",
      undefined,
      { resumeAt: 245, forceResume: true }
    );
  });
});
