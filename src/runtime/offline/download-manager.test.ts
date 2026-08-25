import { beforeEach, describe, expect, it, vi } from "vitest";

const provider = {
  id: "hls-local" as const,
  startDownload: vi.fn(),
};

vi.mock("@tauri-apps/api/core", () => ({
  Channel: class MockChannel {
    constructor(readonly onmessage: (message: unknown) => void) {}
  },
  isTauri: vi.fn(() => true),
  invoke: vi.fn(),
  convertFileSrc: vi.fn((path: string) => `asset://localhost/${path}`),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => () => {}),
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
import { startRuntimeOfflineDownload } from "./download-manager";

describe("download manager", () => {
  beforeEach(() => {
    localStorage.clear();
    provider.startDownload.mockReset();
    vi.mocked(invoke).mockReset();
  });

  it("stores completed downloads as in-app HLS folders", async () => {
    provider.startDownload.mockResolvedValue({
      downloadId: "movie-a_Tap 1",
      savedPath: "/data/user/0/com.cyphim.app/files/offline/movie-a_tap-1/index.m3u8",
      storageFormat: "hls-folder",
      streamKind: "hls",
      playbackMode: "in-app",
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
    expect(saved.storageFormat).toBe("hls-folder");
    expect(saved.playbackMode).toBe("in-app");
    expect(saved.streamKind).toBe("hls");
    expect(saved.kind).toBe("hls");
    expect(saved.containerFormat).toBeUndefined();
    expect(saved.progressStage).toBe("completed");
  });

  it("maps HLS segment failures without a remux stage", async () => {
    provider.startDownload.mockRejectedValue(
      new Error("offline_error::segment_download_failed::downloading::Không tải được segment HLS.")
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
    ).rejects.toThrow("Không tải được segment HLS.");

    const saved = getOfflineDownloads()[0];
    expect(saved.status).toBe("failed");
    expect(saved.failureCode).toBe("segment_download_failed");
    expect(saved.failureStep).toBe("downloading");
    expect(saved.errorMessage).toBe("Không tải được segment HLS.");
    expect(saved.progressStage).toBe("failed");
  });

});
