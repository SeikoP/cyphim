import { beforeEach, describe, expect, it, vi } from "vitest";

const provider = {
  id: "android-native" as const,
  startDownload: vi.fn(),
};

vi.mock("@tauri-apps/api/core", () => ({
  Channel: class MockChannel {
    constructor(readonly onmessage: (message: unknown) => void) {}
  },
  isTauri: vi.fn(() => true),
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => () => {}),
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openPath: vi.fn(),
}));

vi.mock("./offline-provider", () => ({
  resolveOfflineDownloadProvider: vi.fn(() => provider),
}));

vi.mock("../recovery/operation-recovery", () => ({
  registerOperationFailure: vi.fn(),
  registerOperationRecovery: vi.fn(),
}));

import { getOfflineDownloads } from "../../services/offline-downloads";
import { invoke } from "@tauri-apps/api/core";
import { launchRuntimeNativePlayer, startRuntimeOfflineDownload } from "./download-manager";
import type { RuntimeNativePlayerLaunchRequest, RuntimeNativePlayerResult } from "../api/types";

const nativeRequest: RuntimeNativePlayerLaunchRequest = {
  mediaId: "movie-a__Tap 1",
  movieSlug: "movie-a",
  movieName: "Movie A",
  episodeName: "Tap 1",
  episodeSlug: "tap-1",
  sourceKind: "hls",
  sourceUrl: "https://cdn.example/master.m3u8",
  title: "Movie A - Tap 1",
  serverName: "VIP",
};

const nativeCloseResult: RuntimeNativePlayerResult = {
  status: "close",
  position: 30,
  duration: 1200,
  ended: false,
  requestedAction: null,
  error: null,
};

describe("download manager", () => {
  beforeEach(() => {
    localStorage.clear();
    provider.startDownload.mockReset();
    vi.mocked(invoke).mockReset();
  });

  it("stores Android native downloads as completed external media files", async () => {
    provider.startDownload.mockResolvedValue({
      downloadId: "movie-a_Tap 1",
      savedPath: "/storage/emulated/0/Download/CyPhim/movie-a_tap-1.mp4",
      storageFormat: "media-file",
      streamKind: "media",
      playbackMode: "external-only",
      finalMimeHint: "video/mp4",
      containerFormat: "mp4",
    });

    await startRuntimeOfflineDownload({
      mediaId: "movie-a__Tap 1",
      movieSlug: "movie-a",
      movieName: "Movie A",
      episodeName: "Tap 1",
      sourceUrl: "https://cdn.example/master.m3u8",
      sourceType: "hls",
      preferredKind: "hls",
    });

    const saved = getOfflineDownloads()[0];
    expect(saved.status).toBe("completed");
    expect(saved.storageFormat).toBe("media-file");
    expect(saved.playbackMode).toBe("external-only");
    expect(saved.streamKind).toBe("media");
    expect(saved.kind).toBe("media");
    expect(saved.containerFormat).toBe("mp4");
    expect(saved.progressStage).toBe("completed");
  });

  it("maps native remux failures to failed offline items with remuxing step", async () => {
    provider.startDownload.mockRejectedValue(
      new Error("offline_error::remux_failed::remuxing::ffmpeg remux TS sang MP4 thất bại.")
    );

    await expect(
      startRuntimeOfflineDownload({
        mediaId: "movie-b__Tap 2",
        movieSlug: "movie-b",
        movieName: "Movie B",
        episodeName: "Tap 2",
        sourceUrl: "https://cdn.example/master.m3u8",
        sourceType: "hls",
        preferredKind: "hls",
      })
    ).rejects.toThrow("ffmpeg remux TS sang MP4 thất bại.");

    const saved = getOfflineDownloads()[0];
    expect(saved.status).toBe("failed");
    expect(saved.failureCode).toBe("remux_failed");
    expect(saved.failureStep).toBe("remuxing");
    expect(saved.errorMessage).toBe("ffmpeg remux TS sang MP4 thất bại.");
    expect(saved.progressStage).toBe("failed");
  });

  it("reuses an in-flight native launch for duplicate opens by default", async () => {
    vi.mocked(invoke).mockResolvedValue(nativeCloseResult);

    const first = launchRuntimeNativePlayer(nativeRequest);
    const second = launchRuntimeNativePlayer(nativeRequest);

    await expect(second).resolves.toEqual(nativeCloseResult);
    await expect(first).resolves.toEqual(nativeCloseResult);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("replaces a stalled native launch when retry explicitly requests a fresh open", async () => {
    vi.mocked(invoke)
      .mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce(nativeCloseResult);

    void launchRuntimeNativePlayer(nativeRequest);
    await expect(
      launchRuntimeNativePlayer(nativeRequest, { replaceExisting: true })
    ).resolves.toEqual(nativeCloseResult);

    expect(invoke).toHaveBeenCalledTimes(2);
  });
});
