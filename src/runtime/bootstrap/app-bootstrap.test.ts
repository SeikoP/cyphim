// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const configState = vi.hoisted(() => ({
  device: "android" as "android" | "desktop",
}));

const autoSyncState = vi.hoisted(() => ({
  startAutoSync: vi.fn(),
  stopAutoSync: vi.fn(),
}));

const episodeNotifierState = vi.hoisted(() => ({
  startEpisodeNotifier: vi.fn(),
  stopEpisodeNotifier: vi.fn(),
}));

const appUpdateState = vi.hoisted(() => ({
  startAppUpdateChecks: vi.fn(() => appUpdateState.stopAppUpdateChecks),
  stopAppUpdateChecks: vi.fn(),
}));

vi.mock("../config/app-config", () => ({
  getAppRuntimeConfig: () => ({
    device: configState.device,
    deferredServices: false,
    missingEnvKeys: [],
    uiProfile: configState.device === "android" ? "android-compact" : "desktop",
  }),
}));

vi.mock("../../services/auto-sync", () => autoSyncState);
vi.mock("../../services/episode-notifier", () => episodeNotifierState);
vi.mock("../updates/app-updates", () => appUpdateState);
vi.mock("../capabilities/app-capabilities", () => ({
  detectAppRuntimeCapabilities: () => ({}),
}));
vi.mock("../status/runtime-status", () => ({
  createRuntimeStatus: () => ({}),
  setRuntimeStatus: vi.fn(),
}));
vi.mock("../storage/storage-migrations", () => ({
  runStorageMigrations: vi.fn(),
}));

describe("startAppRuntimeServices", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    configState.device = "android";
    autoSyncState.startAutoSync.mockClear();
    autoSyncState.stopAutoSync.mockClear();
    episodeNotifierState.startEpisodeNotifier.mockClear();
    episodeNotifierState.stopEpisodeNotifier.mockClear();
    appUpdateState.startAppUpdateChecks.mockClear();
    appUpdateState.stopAppUpdateChecks.mockClear();
  });

  it("starts auto-sync on Android without starting the episode notifier", async () => {
    const { startAppRuntimeServices } = await import("./app-bootstrap");

    const cleanup = startAppRuntimeServices();
    await vi.runAllTimersAsync();

    expect(autoSyncState.startAutoSync).toHaveBeenCalledTimes(1);
    expect(episodeNotifierState.startEpisodeNotifier).not.toHaveBeenCalled();
    expect(appUpdateState.startAppUpdateChecks).toHaveBeenCalledTimes(1);

    cleanup();
    expect(autoSyncState.stopAutoSync).toHaveBeenCalledTimes(1);
    expect(appUpdateState.stopAppUpdateChecks).toHaveBeenCalledTimes(1);
  });

  it("starts both auto-sync and episode notifier outside Android", async () => {
    configState.device = "desktop";
    const { startAppRuntimeServices } = await import("./app-bootstrap");

    const cleanup = startAppRuntimeServices();
    await vi.runAllTimersAsync();

    expect(autoSyncState.startAutoSync).toHaveBeenCalledTimes(1);
    expect(episodeNotifierState.startEpisodeNotifier).toHaveBeenCalledTimes(1);
    expect(appUpdateState.startAppUpdateChecks).toHaveBeenCalledTimes(1);

    cleanup();
    expect(autoSyncState.stopAutoSync).toHaveBeenCalledTimes(1);
    expect(episodeNotifierState.stopEpisodeNotifier).toHaveBeenCalledTimes(1);
    expect(appUpdateState.stopAppUpdateChecks).toHaveBeenCalledTimes(1);
  });
});
