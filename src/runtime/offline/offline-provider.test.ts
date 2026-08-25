import { beforeEach, describe, expect, it, vi } from "vitest";

const runtimeState = vi.hoisted(() => ({ device: "android" as "android" | "desktop" }));

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => true),
  invoke: vi.fn(async () => ({
    downloadId: "movie-a__tap-1",
    savedPath: "/offline/movie-a_tap-1/index.m3u8",
    storageFormat: "hls-folder",
    streamKind: "hls",
    playbackMode: "in-app",
  })),
}));

vi.mock("../status/runtime-status", () => ({
  getRuntimeStatus: () => ({
    config: {
      device: runtimeState.device,
      offlineDownloadProvider: "hls-local",
    },
  }),
}));

import { invoke } from "@tauri-apps/api/core";
import { resolveOfflineDownloadProvider } from "./offline-provider";

describe("HLS local download provider", () => {
  beforeEach(() => {
    runtimeState.device = "android";
    vi.mocked(invoke).mockClear();
  });

  it("uses the same HLS provider and command on Android", async () => {
    const provider = resolveOfflineDownloadProvider();
    expect(provider.id).toBe("hls-local");

    await provider.startDownload({
      mediaId: "movie-a__tap-1",
      movieSlug: "movie-a",
      movieName: "Movie A",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      sourceUrl: "https://cdn.example/master.m3u8",
      sourceType: "hls",
      preferredKind: "hls",
    });

    expect(invoke).toHaveBeenCalledWith("download_hls_offline", {
      url: "https://cdn.example/master.m3u8",
      fileName: "movie-a_tap-1",
      downloadId: "movie-a__tap-1",
    });
  });

  it("uses the same HLS provider on desktop", () => {
    runtimeState.device = "desktop";
    expect(resolveOfflineDownloadProvider().id).toBe("hls-local");
  });

  it("rejects non-HLS URLs before invoking native code", async () => {
    const provider = resolveOfflineDownloadProvider();
    await expect(provider.startDownload({
      mediaId: "movie-a__tap-1",
      movieSlug: "movie-a",
      movieName: "Movie A",
      episodeName: "Tập 1",
      sourceUrl: "https://cdn.example/video.mp4",
      sourceType: "media",
      preferredKind: "media",
    })).rejects.toThrow("Chỉ hỗ trợ tải nguồn HLS/m3u8");
    expect(invoke).not.toHaveBeenCalled();
  });
});
