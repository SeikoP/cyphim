import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginWatchHistorySync,
  clearWatchHistorySyncStatus,
  completeWatchHistorySync,
  getWatchHistorySyncStatus,
  markWatchHistorySyncPending,
} from "./watch-history-sync-status";

describe("watch history sync status", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-03T08:00:00.000Z"));
    clearWatchHistorySyncStatus();
  });

  afterEach(() => {
    clearWatchHistorySyncStatus();
    vi.useRealTimers();
  });

  it("keeps the synced badge stable during passive background sync", () => {
    completeWatchHistorySync({ cloudUserId: "user-1" });
    const firstSyncedAt = getWatchHistorySyncStatus().lastSuccessfulSyncAt;

    vi.advanceTimersByTime(10_000);
    beginWatchHistorySync([]);
    expect(getWatchHistorySyncStatus().phase).toBe("synced");

    completeWatchHistorySync({ cloudUserId: "user-1" });
    expect(getWatchHistorySyncStatus().lastSuccessfulSyncAt).toBe(firstSyncedAt);
  });

  it("updates the timestamp after the passive sync cooldown", () => {
    completeWatchHistorySync({ cloudUserId: "user-1" });
    const firstSyncedAt = getWatchHistorySyncStatus().lastSuccessfulSyncAt;

    vi.advanceTimersByTime(61_000);
    beginWatchHistorySync([]);
    completeWatchHistorySync({ cloudUserId: "user-1" });

    expect(getWatchHistorySyncStatus().lastSuccessfulSyncAt).not.toBe(firstSyncedAt);
  });

  it("keeps the last synced label stable during rapid progress writes", () => {
    completeWatchHistorySync({ cloudUserId: "user-1" });
    const firstSyncedAt = getWatchHistorySyncStatus().lastSuccessfulSyncAt;

    vi.advanceTimersByTime(10_000);
    markWatchHistorySyncPending({ pendingCount: 1, cloudUserId: "user-1" });
    beginWatchHistorySync(["movie-1__episode-6"]);
    completeWatchHistorySync({ cloudUserId: "user-1" });

    expect(getWatchHistorySyncStatus().lastSuccessfulSyncAt).toBe(firstSyncedAt);
    expect(getWatchHistorySyncStatus().phase).toBe("synced");
    expect(getWatchHistorySyncStatus().pendingCount).toBe(0);
  });
});
