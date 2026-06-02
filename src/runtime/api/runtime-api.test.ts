import { beforeEach, describe, expect, it, vi } from "vitest";

const tauriMock = vi.hoisted(() => ({
  invoke: vi.fn(),
  isTauri: vi.fn(() => true),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: tauriMock.invoke,
  isTauri: tauriMock.isTauri,
}));

vi.mock("../../services/offline-downloads", () => ({
  getOfflineDownloads: () => [],
}));

vi.mock("../offline/download-manager", () => ({
  deleteRuntimeOfflineItem: vi.fn(),
  openRuntimeOfflineItem: vi.fn(),
  openRuntimeOfflineItemExternally: vi.fn(),
  startRuntimeOfflineDownload: vi.fn(),
}));

import { mediaRuntime } from "./runtime-api";

describe("mediaRuntime Android system controls", () => {
  beforeEach(() => {
    tauriMock.invoke.mockReset();
    tauriMock.isTauri.mockReturnValue(true);
  });

  it("bridges media volume and system brightness through the Android plugin", async () => {
    tauriMock.invoke
      .mockResolvedValueOnce({ current: 7, max: 15, percent: 47 })
      .mockResolvedValueOnce({ current: 8, max: 15, percent: 53 })
      .mockResolvedValueOnce({ current: 128, max: 255, percent: 50, canWrite: true })
      .mockResolvedValueOnce({ current: 180, max: 255, percent: 71, canWrite: true })
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(undefined);

    await expect(mediaRuntime.getSystemMediaVolume()).resolves.toEqual({ current: 7, max: 15, percent: 47 });
    await expect(mediaRuntime.setSystemMediaVolume(53)).resolves.toEqual({ current: 8, max: 15, percent: 53 });
    await expect(mediaRuntime.getSystemBrightness()).resolves.toEqual({ current: 128, max: 255, percent: 50, canWrite: true });
    await expect(mediaRuntime.setSystemBrightness(71)).resolves.toEqual({ current: 180, max: 255, percent: 71, canWrite: true });
    await expect(mediaRuntime.canWriteSystemSettings()).resolves.toBe(true);
    await mediaRuntime.openWriteSettingsPanel();

    expect(tauriMock.invoke).toHaveBeenNthCalledWith(1, "plugin:immersive-mode|getSystemMediaVolume");
    expect(tauriMock.invoke).toHaveBeenNthCalledWith(2, "plugin:immersive-mode|setSystemMediaVolume", { percent: 53 });
    expect(tauriMock.invoke).toHaveBeenNthCalledWith(3, "plugin:immersive-mode|getSystemBrightness");
    expect(tauriMock.invoke).toHaveBeenNthCalledWith(4, "plugin:immersive-mode|setSystemBrightness", { percent: 71 });
    expect(tauriMock.invoke).toHaveBeenNthCalledWith(5, "plugin:immersive-mode|canWriteSystemSettings");
    expect(tauriMock.invoke).toHaveBeenNthCalledWith(6, "plugin:immersive-mode|openWriteSettingsPanel");
  });

  it("falls back to Rust Android system control commands when plugin targets are unavailable", async () => {
    tauriMock.invoke
      .mockRejectedValueOnce(new Error("plugin command missing"))
      .mockRejectedValueOnce(new Error("camel plugin command missing"))
      .mockRejectedValueOnce(new Error("snake plugin command missing"))
      .mockRejectedValueOnce(new Error("camel snake plugin command missing"))
      .mockResolvedValueOnce({ current: 9, max: 15, percent: 60 })
      .mockRejectedValueOnce(new Error("plugin command missing"))
      .mockRejectedValueOnce(new Error("camel plugin command missing"))
      .mockRejectedValueOnce(new Error("snake plugin command missing"))
      .mockRejectedValueOnce(new Error("camel snake plugin command missing"))
      .mockResolvedValueOnce({ current: 153, max: 255, percent: 60, canWrite: true });

    await expect(mediaRuntime.setSystemMediaVolume(60)).resolves.toEqual({ current: 9, max: 15, percent: 60 });
    await expect(mediaRuntime.setSystemBrightness(60)).resolves.toEqual({ current: 153, max: 255, percent: 60, canWrite: true });

    expect(tauriMock.invoke).toHaveBeenNthCalledWith(5, "set_system_media_volume", { percent: 60 });
    expect(tauriMock.invoke).toHaveBeenNthCalledWith(10, "set_system_brightness", { percent: 60 });
  });

  it("tries camelized Android plugin targets for system controls", async () => {
    tauriMock.invoke
      .mockRejectedValueOnce(new Error("hyphen plugin command missing"))
      .mockResolvedValueOnce({ current: 6, max: 15, percent: 40 })
      .mockRejectedValueOnce(new Error("hyphen plugin command missing"))
      .mockResolvedValueOnce({ current: 102, max: 255, percent: 40, canWrite: true });

    await expect(mediaRuntime.setSystemMediaVolume(40)).resolves.toEqual({ current: 6, max: 15, percent: 40 });
    await expect(mediaRuntime.setSystemBrightness(40)).resolves.toEqual({ current: 102, max: 255, percent: 40, canWrite: true });

    expect(tauriMock.invoke).toHaveBeenNthCalledWith(2, "plugin:immersiveMode|setSystemMediaVolume", { percent: 40 });
    expect(tauriMock.invoke).toHaveBeenNthCalledWith(4, "plugin:immersiveMode|setSystemBrightness", { percent: 40 });
  });
});
