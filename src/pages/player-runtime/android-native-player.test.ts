import { describe, expect, it } from "vitest";
import type { AppRuntimeStatus } from "../../runtime/status/runtime-status";
import {
  createAndroidNativePlayerLaunchPayload,
  createAndroidNativePlayerSessionKey,
  launchSharedAndroidNativePlayer,
  resolveAndroidNativeEpisodeNavigation,
  shouldUseAndroidNativePlayer,
} from "./android-native-player";
import type { PlaybackRouteState } from "./utils";

function createRuntimeStatus(supportsAndroidNativePlayback: boolean): AppRuntimeStatus {
  return {
    config: {
      mode: "tauri",
      device: supportsAndroidNativePlayback ? "android" : "desktop",
      uiProfile: supportsAndroidNativePlayback ? "android-compact" : "default",
      androidNativePlaybackEnabled: supportsAndroidNativePlayback,
      requiredEnvKeys: [],
      missingEnvKeys: [],
      cloudEnabled: true,
      tmdbEnabled: true,
      ophimBaseUrl: "https://ophim1.com",
      offlineResolverUrl: null,
      offlineDownloadProvider: supportsAndroidNativePlayback ? "android-native" : "desktop-local",
      deferredServices: supportsAndroidNativePlayback,
      reducedMotionAndroid: supportsAndroidNativePlayback,
      androidExternalDownloadSupported: supportsAndroidNativePlayback,
      androidRequiresExternalPlayback: supportsAndroidNativePlayback,
      androidDirectDownloadOnly: false,
    },
    capabilities: {
      tauri: true,
      notifications: true,
      offlineDownload: true,
      offlineLocalPipeline: !supportsAndroidNativePlayback,
      offlineAndroidNative: supportsAndroidNativePlayback,
      offlineServerPipeline: false,
      supportsAndroidNativePlayback,
      directHls: true,
      nativeHls: false,
      localStorage: true,
      compactUi: supportsAndroidNativePlayback,
      deferredServices: supportsAndroidNativePlayback,
      reducedMotion: supportsAndroidNativePlayback,
    },
    issues: [],
    warningMessage: null,
    initializedAt: 1,
  };
}

const routeState: PlaybackRouteState = {
  embedUrl: "https://embed.example/current",
  m3u8Url: "https://cdn.example/current.m3u8",
  mpegtsUrl: "",
  mediaUrl: "",
  resumeAt: 96,
  movieSlug: "phim-a",
  movieName: "Phim A",
  posterUrl: "https://img.example/poster.jpg",
  episodeName: "Tập 2",
  episodeSlug: "tap-2",
  serverName: "VIP",
};

describe("android native playback helpers", () => {
  it("uses native playback only for supported android direct sources", () => {
    const androidRuntime = createRuntimeStatus(true);
    const desktopRuntime = createRuntimeStatus(false);

    expect(shouldUseAndroidNativePlayer(androidRuntime, "hls")).toBe(true);
    expect(shouldUseAndroidNativePlayer(androidRuntime, "media")).toBe(true);
    expect(shouldUseAndroidNativePlayer(androidRuntime, "embed")).toBe(false);
    expect(shouldUseAndroidNativePlayer(androidRuntime, "mpegts")).toBe(false);
    expect(shouldUseAndroidNativePlayer(desktopRuntime, "hls")).toBe(false);
  });

  it("resolves previous and next playable episodes on the active server", () => {
    const navigation = resolveAndroidNativeEpisodeNavigation(
      {
        name: "VIP",
        items: [
          { name: "Tập 1", slug: "tap-1", link_embed: "https://embed.example/1", link_m3u8: "" },
          { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/2", link_m3u8: "https://cdn.example/2.m3u8" },
          { name: "Tập 3", slug: "tap-3", link_embed: "", link_m3u8: "" },
          { name: "Tập 4", slug: "tap-4", link_embed: "https://embed.example/4", link_m3u8: "https://cdn.example/4.m3u8" },
        ],
      },
      routeState
    );

    expect(navigation.prevEpisode).toEqual({
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      serverName: "VIP",
      embedUrl: "https://embed.example/1",
      m3u8Url: "",
      mediaUrl: "",
      mpegtsUrl: "",
    });
    expect(navigation.nextEpisode).toEqual({
      episodeName: "Tập 4",
      episodeSlug: "tap-4",
      serverName: "VIP",
      embedUrl: "https://embed.example/4",
      m3u8Url: "https://cdn.example/4.m3u8",
      mediaUrl: "",
      mpegtsUrl: "",
    });
  });

  it("builds a native launch payload that stays route-safe for episode navigation", () => {
    const payload = createAndroidNativePlayerLaunchPayload({
      routeState,
      sourceKind: "hls",
      sourceUrl: "https://cdn.example/current.m3u8",
      serverName: "VIP",
      nextEpisode: {
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        serverName: "VIP",
        embedUrl: "https://embed.example/3",
        m3u8Url: "https://cdn.example/3.m3u8",
      },
      prevEpisode: null,
    });

    expect(payload).toEqual({
      mediaId: "phim-a__Tập 2",
      sourceKind: "hls",
      sourceUrl: "https://cdn.example/current.m3u8",
      title: "Phim A · Tập 2",
      resumeAt: 96,
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "https://img.example/poster.jpg",
      episodeName: "Tập 2",
      episodeSlug: "tap-2",
      serverName: "VIP",
      nextEpisode: {
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        serverName: "VIP",
        embedUrl: "https://embed.example/3",
        m3u8Url: "https://cdn.example/3.m3u8",
      },
      prevEpisode: null,
    });
  });

  it("creates a stable session key for one android native playback target", () => {
    expect(createAndroidNativePlayerSessionKey({
      routeState,
      sourceKind: "hls",
      sourceUrl: "https://cdn.example/current.m3u8",
      serverName: "VIP",
    })).toBe("phim-a::tap-2::VIP::hls::https://cdn.example/current.m3u8");
  });

  it("dedupes concurrent native launches for the same session key", async () => {
    const checkpoints: number[] = [];
    let launchCount = 0;
    const callbacks: {
      emitCheckpoint?: (position: number) => void;
      resolveLaunch?: (value: {
        status: "close";
        position: number;
        duration: number;
        ended: false;
        requestedAction: null;
        error: null;
      }) => void;
    } = {};

    const launchA = launchSharedAndroidNativePlayer({
      sessionKey: "same-session",
      launch: (onCheckpoint) => {
        launchCount += 1;
        callbacks.emitCheckpoint = (position) => {
          onCheckpoint({
            position,
            duration: 120,
            ended: false,
            isPlaying: true,
            reason: "progress",
          });
        };
        return new Promise((resolve) => {
          callbacks.resolveLaunch = resolve;
        });
      },
      onCheckpoint: (checkpoint) => checkpoints.push(checkpoint.position),
    });

    const launchB = launchSharedAndroidNativePlayer({
      sessionKey: "same-session",
      launch: async () => {
        launchCount += 1;
        return {
          status: "close",
          position: 99,
          duration: 120,
          ended: false,
          requestedAction: null,
          error: null,
        };
      },
      onCheckpoint: (checkpoint) => checkpoints.push(checkpoint.position + 1),
    });

    if (callbacks.emitCheckpoint) {
      callbacks.emitCheckpoint(12);
    }
    if (callbacks.resolveLaunch) {
      callbacks.resolveLaunch({
        status: "close",
        position: 24,
        duration: 120,
        ended: false,
        requestedAction: null,
        error: null,
      });
    }

    const [resultA, resultB] = await Promise.all([launchA.promise, launchB.promise]);
    launchA.unsubscribe();
    launchB.unsubscribe();

    expect(launchCount).toBe(1);
    expect(resultA).toEqual(resultB);
    expect(checkpoints).toEqual([12, 13]);
  });
});
