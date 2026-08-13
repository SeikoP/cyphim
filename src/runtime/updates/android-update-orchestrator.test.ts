import { describe, expect, it, vi } from "vitest";
import type { AndroidNativeManifest } from "./android-update-types";
import {
  autoDownloadAndroidUpdate,
  requestAndroidUpdateInstall,
} from "./android-update-orchestrator";

const manifest: AndroidNativeManifest = {
  version: "1.2.4",
  notes: "Fix updater",
  pubDate: "2026-07-22T00:00:00Z",
  releaseUrl: "https://example.test/release",
  apkUrl: "https://example.test/app.apk",
  sha256: "abc123",
};

function createClient() {
  return {
    fetchManifest: vi.fn(),
    getCurrentVersion: vi.fn().mockResolvedValue("1.2.4"),
    startDownload: vi.fn().mockResolvedValue("download-1"),
    getDownloadStatus: vi.fn(),
    installDownloadedUpdate: vi.fn().mockResolvedValue(undefined),
    getInstallCapability: vi.fn().mockResolvedValue({
      canRequestPackageInstalls: true,
      permissionSettingsTarget: "app-source" as const,
    }),
    openInstallPermissionSettings: vi.fn().mockResolvedValue(undefined),
    discardDownloadedUpdate: vi.fn().mockResolvedValue(undefined),
  };
}

describe("Android update orchestration", () => {
  it("downloads, verifies, and leaves the APK ready for manual install", async () => {
    const client = createClient();
    client.getDownloadStatus
      .mockResolvedValueOnce({
        id: "download-1", phase: "downloading", downloadedBytes: 50, totalBytes: 100, errorMessage: "",
      })
      .mockResolvedValueOnce({
        id: "download-1", phase: "verifying", downloadedBytes: 100, totalBytes: 100, errorMessage: "",
      })
      .mockResolvedValueOnce({
        id: "download-1", phase: "ready", downloadedBytes: 100, totalBytes: 100, errorMessage: "",
      });
    const onStatus = vi.fn();

    await expect(autoDownloadAndroidUpdate(manifest, onStatus, {
      client,
      pollIntervalMs: 0,
    })).resolves.toEqual({ downloadId: "download-1" });

    expect(onStatus.mock.calls.map(([status]) => status.phase))
      .toEqual(["downloading", "verifying", "ready"]);
    expect(client.installDownloadedUpdate).not.toHaveBeenCalled();
    expect(client.getInstallCapability).not.toHaveBeenCalled();
  });

  it("never starts installation automatically after download", async () => {
    const client = createClient();
    client.getDownloadStatus.mockResolvedValue({
      id: "download-1", phase: "ready", downloadedBytes: 100, totalBytes: 100, errorMessage: "",
    });
    client.getInstallCapability.mockResolvedValue({
      canRequestPackageInstalls: true,
      permissionSettingsTarget: "app-source" as const,
    });

    await expect(autoDownloadAndroidUpdate(manifest, vi.fn(), {
      client,
      pollIntervalMs: 0,
    })).resolves.toEqual({ downloadId: "download-1" });
    expect(client.getInstallCapability).not.toHaveBeenCalled();
    expect(client.installDownloadedUpdate).not.toHaveBeenCalled();
  });

  it("opens install settings when permission is missing", async () => {
    const client = createClient();
    client.getInstallCapability.mockResolvedValue({
      canRequestPackageInstalls: false,
      permissionSettingsTarget: "app-source" as const,
    });

    await expect(requestAndroidUpdateInstall("download-1", { client }))
      .resolves.toBe("permission-required");
    expect(client.openInstallPermissionSettings).toHaveBeenCalledTimes(1);
    expect(client.installDownloadedUpdate).not.toHaveBeenCalled();
  });
});
