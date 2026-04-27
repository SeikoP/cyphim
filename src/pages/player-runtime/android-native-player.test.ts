import { describe, expect, it } from "vitest";
import type { AppRuntimeStatus } from "../../runtime/status/runtime-status";
import {
  createAndroidNativePlayerLaunchPayload,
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
});
