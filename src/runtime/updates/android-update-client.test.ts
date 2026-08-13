import { beforeEach, describe, expect, it, vi } from "vitest";

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauriMocks.invoke(...args),
}));

import { androidUpdateClient } from "./android-update-client";

describe("androidUpdateClient", () => {
  beforeEach(() => {
    tauriMocks.invoke.mockReset();
  });

  it("uses the native plugin to fetch the release manifest", async () => {
    tauriMocks.invoke.mockResolvedValue({ version: "1.2.4" });

    await expect(androidUpdateClient.fetchManifest("https://example.test/latest.json"))
      .resolves.toEqual({ version: "1.2.4" });
    expect(tauriMocks.invoke).toHaveBeenCalledWith(
      "plugin:android-updater|fetchManifest",
      { manifestUrl: "https://example.test/latest.json" },
    );
  });

  it("reads the installed Android package version from the native plugin", async () => {
    tauriMocks.invoke.mockResolvedValue("1.2.5");

    await expect(androidUpdateClient.getCurrentVersion()).resolves.toBe("1.2.5");
    expect(tauriMocks.invoke).toHaveBeenCalledWith(
      "plugin:android-updater|getCurrentVersion",
    );
  });

  it("forwards download, status, install, permission, and cleanup commands", async () => {
    tauriMocks.invoke
      .mockResolvedValueOnce("download-1")
      .mockResolvedValueOnce({ id: "download-1", phase: "ready" })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce({
        canRequestPackageInstalls: true,
        permissionSettingsTarget: "app-source",
      })
      .mockResolvedValueOnce("app-source")
      .mockResolvedValueOnce(undefined);

    await androidUpdateClient.startDownload("https://example.test/app.apk", "abc123", "1.2.4");
    await androidUpdateClient.getDownloadStatus("download-1");
    await androidUpdateClient.installDownloadedUpdate("download-1");
    await androidUpdateClient.getInstallCapability();
    await androidUpdateClient.openInstallPermissionSettings();
    await androidUpdateClient.discardDownloadedUpdate("download-1");

    expect(tauriMocks.invoke.mock.calls).toEqual([
      ["plugin:android-updater|startDownload", {
        apkUrl: "https://example.test/app.apk",
        expectedSha256: "abc123",
        version: "1.2.4",
      }],
      ["plugin:android-updater|getDownloadStatus", { downloadId: "download-1" }],
      ["plugin:android-updater|installDownloadedUpdate", { downloadId: "download-1" }],
      ["plugin:android-updater|getInstallCapability"],
      ["plugin:android-updater|openInstallPermissionSettings"],
      ["plugin:android-updater|discardDownloadedUpdate", { downloadId: "download-1" }],
    ]);
  });

  it("normalizes native command failures", async () => {
    tauriMocks.invoke.mockRejectedValue({ message: "Native download failed" });

    await expect(androidUpdateClient.getDownloadStatus("download-1"))
      .rejects.toThrow("Native download failed");
  });
});
