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
    canonicalMovieKey: "",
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

  it("falls back to a same-episode source when source slugs differ by provider", () => {
    const sourceSpecificEpisode = {
      name: "1",
      slug: "tap-01",
      episodeKey: "tap-1",
      link_m3u8: "https://stream.example/provider-b-e1.m3u8",
      link_embed: "https://embed.example/provider-b-e1",
    };
    const availableServers: PlayerServer[] = [
      {
        name: "PhimAPI · Vietsub",
        items: [{ ...currentEpisode, name: "Tập 1", slug: "tap-1", episodeKey: "tap-1" }],
      },
      { name: "Nguồn phụ · Vietsub", items: [sourceSpecificEpisode] },
    ];
    const jumpToEpisode = vi.fn();
    const setSessionState = vi.fn();

    const { result } = renderHook(() => usePlaybackRecoveryController({
      recoveryKey: "phim-a::tap-1::PhimAPI · Vietsub",
      routeState: createRouteState({
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        serverName: "PhimAPI · Vietsub",
      }),
      state: createRuntimeState(availableServers, { resolvedServerName: "PhimAPI · Vietsub" }),
      switchedServerKeysRef: { current: new Set<string>() },
      setSessionState,
      jumpToEpisode,
    }));

    expect(result.current.switchToAlternativeHls("Nguồn M3U8 lỗi")).toBe(true);
    expect(jumpToEpisode).toHaveBeenCalledWith(
      sourceSpecificEpisode,
      "Nguồn phụ · Vietsub",
      undefined,
      { resumeAt: 245, forceResume: true }
    );
  });

  it("falls back to an embed-only source for the same episode when no alternate M3U8 exists", () => {
    const embedOnlyEpisode = {
      name: "Tập 4",
      slug: "tap-4",
      episodeKey: "tap-4",
      link_embed: "https://embed.example/provider-b-e4",
    };
    const availableServers: PlayerServer[] = [
      { name: "PhimAPI · Vietsub", items: [currentEpisode] },
      { name: "Nguồn phụ · Vietsub", items: [embedOnlyEpisode] },
    ];
    const jumpToEpisode = vi.fn();
    const setSessionState = vi.fn();

    const { result } = renderHook(() => usePlaybackRecoveryController({
      recoveryKey: "phim-a::tap-4::PhimAPI · Vietsub",
      routeState: createRouteState({ serverName: "PhimAPI · Vietsub" }),
      state: createRuntimeState(availableServers, { resolvedServerName: "PhimAPI · Vietsub" }),
      switchedServerKeysRef: { current: new Set<string>() },
      setSessionState,
      jumpToEpisode,
    }));

    expect(result.current.switchToAlternativeHls("Nguồn M3U8 lỗi")).toBe(true);
    expect(jumpToEpisode).toHaveBeenCalledWith(
      embedOnlyEpisode,
      "Nguồn phụ · Vietsub",
      "embed",
      { resumeAt: 245, forceResume: true }
    );
  });

  it("không quay lại server đã lỗi khi server dự phòng cũng lỗi (không chuyển qua lại vô hạn)", () => {
    // Nguồn khác đặt slug khác ("tap-04") cho cùng tập.
    const thirdEpisode = { ...alternativeEpisode, slug: "tap-04", link_m3u8: "https://stream.example/third.m3u8" };
    const availableServers: PlayerServer[] = [
      { name: "VIP 1", items: [currentEpisode] },
      { name: "VIP 2", items: [alternativeEpisode] },
      { name: "VIP 3", items: [thirdEpisode] },
    ];
    // Một Set dùng chung cho cả phiên của tập, như usePlaybackRuntime giữ khi chỉ đổi server.
    const triedServers = { current: new Set<string>() };
    const jumpToEpisode = vi.fn();
    const setSessionState = vi.fn();
    const render = (serverName: string, episodeSlug = "tap-4") => renderHook(() => usePlaybackRecoveryController({
      recoveryKey: `phim-a::tap-4::${serverName}`,
      routeState: createRouteState({ serverName, episodeSlug }),
      state: createRuntimeState(availableServers, { resolvedServerName: serverName }),
      switchedServerKeysRef: triedServers,
      setSessionState,
      jumpToEpisode,
    })).result;

    expect(render("VIP 1").current.switchToAlternativeHls("lỗi")).toBe(true);
    expect(jumpToEpisode).toHaveBeenLastCalledWith(alternativeEpisode, "VIP 2", undefined, expect.anything());

    expect(render("VIP 2").current.switchToAlternativeHls("lỗi")).toBe(true);
    expect(jumpToEpisode).toHaveBeenLastCalledWith(thirdEpisode, "VIP 3", undefined, expect.anything());

    // Hết server chưa thử → dừng lại báo lỗi, không nhảy về VIP 1.
    expect(render("VIP 3", "tap-04").current.switchToAlternativeHls("lỗi")).toBe(false);
    expect(jumpToEpisode).toHaveBeenCalledTimes(2);
    expect(setSessionState).toHaveBeenLastCalledWith({ playerError: "lỗi", phase: "failed" });
  });
});
