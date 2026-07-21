// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppRuntimeConfig } from "../config/app-config";

const mocks = vi.hoisted(() => ({
  fetchManifest: vi.fn(),
  autoDownload: vi.fn(),
  requestInstall: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => true,
}));

vi.mock("./android-update-client", () => ({
  androidUpdateClient: {
    fetchManifest: mocks.fetchManifest,
  },
}));

vi.mock("./android-update-orchestrator", () => ({
  autoDownloadAndroidUpdate: mocks.autoDownload,
  requestAndroidUpdateInstall: mocks.requestInstall,
}));

import {
  checkForAppUpdate,
  getAppUpdateStatus,
  openAndroidUpdateDownload,
} from "./app-updates";

const config = {
  device: "android",
  deferredServices: false,
} as AppRuntimeConfig;

const manifest = {
  version: "99.0.0",
  notes: "Updater ready",
  pubDate: "2026-07-22T00:00:00Z",
  releaseUrl: "https://example.test/release",
  apkUrl: "https://example.test/app.apk",
  sha256: "abc123",
};

describe("Android app updates", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.fetchManifest.mockReset().mockResolvedValue(manifest);
    mocks.autoDownload.mockReset().mockImplementation(async (_manifest, onStatus) => {
      onStatus({
        id: "download-1",
        phase: "downloading",
        downloadedBytes: 50,
        totalBytes: 100,
        errorMessage: "",
      });
      onStatus({
        id: "download-1",
        phase: "ready",
        downloadedBytes: 100,
        totalBytes: 100,
        errorMessage: "",
      });
      return { downloadId: "download-1", autoInstallStarted: false };
    });
    mocks.requestInstall.mockReset().mockResolvedValue("installing");
  });

  it("fetches through native code and automatically downloads a newer APK", async () => {
    await checkForAppUpdate(config);

    expect(mocks.fetchManifest).toHaveBeenCalledTimes(1);
    expect(mocks.autoDownload).toHaveBeenCalledWith(manifest, expect.any(Function));
    expect(getAppUpdateStatus()).toMatchObject({
      phase: "ready",
      platform: "android",
      latestVersion: "99.0.0",
      downloadId: "download-1",
      downloadProgress: 100,
      errorMessage: "",
    });
  });

  it("marks the update as installing when automatic install starts", async () => {
    mocks.autoDownload.mockResolvedValue({
      downloadId: "download-1",
      autoInstallStarted: true,
    });

    await checkForAppUpdate(config);

    expect(getAppUpdateStatus()).toMatchObject({
      phase: "installing",
      downloadId: "download-1",
    });
  });

  it("continues a manual install from the downloaded APK", async () => {
    await checkForAppUpdate(config);
    await openAndroidUpdateDownload();

    expect(mocks.requestInstall).toHaveBeenCalledWith("download-1");
    expect(getAppUpdateStatus().phase).toBe("installing");
  });
});
