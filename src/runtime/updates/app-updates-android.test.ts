// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppRuntimeConfig } from "../config/app-config";

const mocks = vi.hoisted(() => ({
  fetchManifest: vi.fn(),
  getCurrentVersion: vi.fn(),
  autoDownload: vi.fn(),
  requestInstall: vi.fn(),
  retryInstall: vi.fn(),
  getInstallCapability: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => true,
}));

vi.mock("./android-update-client", () => ({
  androidUpdateClient: {
    fetchManifest: mocks.fetchManifest,
    getCurrentVersion: mocks.getCurrentVersion,
    getInstallCapability: mocks.getInstallCapability,
  },
}));

vi.mock("./android-update-orchestrator", () => ({
  autoDownloadAndroidUpdate: mocks.autoDownload,
  requestAndroidUpdateInstall: mocks.requestInstall,
  retryAndroidUpdateInstall: mocks.retryInstall,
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
    mocks.getCurrentVersion.mockReset().mockResolvedValue("1.2.4");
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
    mocks.retryInstall.mockReset().mockResolvedValue("installing");
    mocks.getInstallCapability.mockReset().mockResolvedValue({
      canRequestPackageInstalls: true,
      canAttemptSilentInstall: false,
    });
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

  it("uses the installed Android version instead of the bundled frontend version", async () => {
    mocks.getCurrentVersion.mockResolvedValue("99.0.0");

    await checkForAppUpdate(config);

    expect(mocks.getCurrentVersion).toHaveBeenCalledTimes(1);
    expect(mocks.autoDownload).not.toHaveBeenCalled();
    expect(getAppUpdateStatus()).toMatchObject({
      phase: "up-to-date",
      platform: "android",
      currentVersion: "99.0.0",
      latestVersion: null,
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

  it("continues installation when the app regains focus after permission settings", async () => {
    mocks.requestInstall.mockResolvedValueOnce("permission-required");
    mocks.retryInstall.mockResolvedValueOnce("installing");

    await checkForAppUpdate(config);
    await openAndroidUpdateDownload();
    expect(getAppUpdateStatus().phase).toBe("permission-required");

    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();

    expect(mocks.requestInstall).toHaveBeenCalledTimes(1);
    expect(mocks.retryInstall).toHaveBeenCalledWith("download-1");
    expect(getAppUpdateStatus().phase).toBe("installing");
  });

  it("auto-requests the install permission when an update is ready", async () => {
    mocks.getInstallCapability.mockResolvedValue({
      canRequestPackageInstalls: false,
      canAttemptSilentInstall: false,
    });
    mocks.requestInstall.mockResolvedValue("permission-required");

    await checkForAppUpdate(config);

    expect(mocks.requestInstall).toHaveBeenCalledWith("download-1");
    expect(getAppUpdateStatus().phase).toBe("permission-required");
  });

  it("keeps waiting instead of reopening settings when the user returns without granting", async () => {
    mocks.getInstallCapability.mockResolvedValue({
      canRequestPackageInstalls: false,
      canAttemptSilentInstall: false,
    });
    mocks.requestInstall.mockResolvedValue("permission-required");
    mocks.retryInstall.mockResolvedValue("permission-required");

    await checkForAppUpdate(config);
    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();

    expect(mocks.requestInstall).toHaveBeenCalledTimes(1);
    expect(mocks.retryInstall).toHaveBeenCalledTimes(1);
    expect(getAppUpdateStatus().phase).toBe("permission-required");
  });
});
