// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppRuntimeConfig } from "../config/app-config";

const mocks = vi.hoisted(() => ({
  fetchManifest: vi.fn(),
  getCurrentVersion: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true }));
vi.mock("./android-update-client", () => ({
  androidUpdateClient: { fetchManifest: mocks.fetchManifest, getCurrentVersion: mocks.getCurrentVersion },
}));
vi.mock("./android-update-orchestrator", () => ({
  autoDownloadAndroidUpdate: vi.fn(),
  requestAndroidUpdateInstall: vi.fn(),
  retryAndroidUpdateInstall: vi.fn(),
}));

import { checkForAppUpdate, describeUpdateError, startAppUpdateChecks } from "./app-updates";

const config = { device: "android", deferredServices: false } as AppRuntimeConfig;

describe("update check scheduling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    mocks.getCurrentVersion.mockReset().mockResolvedValue("1.0.0");
    mocks.fetchManifest.mockReset().mockResolvedValue({ version: "1.0.0" });
  });
  afterEach(() => vi.useRealTimers());

  it("still checks after the first scheduler was cleaned up (remount)", async () => {
    startAppUpdateChecks(config)();
    const cleanup = startAppUpdateChecks(config);
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.fetchManifest).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("does not run two checks at the same time", async () => {
    await Promise.all([checkForAppUpdate(config), checkForAppUpdate(config)]);
    expect(mocks.fetchManifest).toHaveBeenCalledTimes(1);
  });
});

describe("describeUpdateError", () => {
  it("maps technical failures to Vietnamese guidance", () => {
    expect(describeUpdateError(new Error("error sending request for url"), "x")).toContain("kết nối");
    expect(describeUpdateError(new Error("HTTP 404 Not Found"), "x")).toContain("bản phát hành");
    expect(describeUpdateError(undefined, "dự phòng")).toBe("dự phòng");
  });
});
