// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const autoSyncMocks = vi.hoisted(() => ({
  libraryListener: null as null | (() => void),
  syncFavoritesWithCloud: vi.fn(),
  syncWatchHistoryWithCloud: vi.fn(),
}));

vi.mock("./library", () => ({
  onLibraryUpdated: (listener: () => void) => {
    autoSyncMocks.libraryListener = listener;
    return () => {
      autoSyncMocks.libraryListener = null;
    };
  },
}));

vi.mock("./cloud", () => ({
  syncFavoritesWithCloud: autoSyncMocks.syncFavoritesWithCloud,
  syncWatchHistoryWithCloud: autoSyncMocks.syncWatchHistoryWithCloud,
}));

import { startAutoSync, stopAutoSync } from "./auto-sync";

describe("auto sync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    autoSyncMocks.libraryListener = null;
    autoSyncMocks.syncFavoritesWithCloud.mockReset();
    autoSyncMocks.syncWatchHistoryWithCloud.mockReset();
    autoSyncMocks.syncWatchHistoryWithCloud.mockResolvedValue(undefined);
    stopAutoSync();
  });

  it("syncs watch history but not favorites for realtime library updates", async () => {
    startAutoSync();

    autoSyncMocks.libraryListener?.();
    await vi.advanceTimersByTimeAsync(800);

    expect(autoSyncMocks.syncWatchHistoryWithCloud).toHaveBeenCalledTimes(1);
    expect(autoSyncMocks.syncFavoritesWithCloud).not.toHaveBeenCalled();
  });

  it("handles rejected background sync without an unhandled rejection", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    autoSyncMocks.syncWatchHistoryWithCloud.mockRejectedValue(new Error("Auth session missing!"));

    startAutoSync();
    autoSyncMocks.libraryListener?.();
    await vi.advanceTimersByTimeAsync(800);

    expect(warnSpy).toHaveBeenCalledWith("Auto-sync to cloud failed:", expect.any(Error));
    warnSpy.mockRestore();
  });
});
