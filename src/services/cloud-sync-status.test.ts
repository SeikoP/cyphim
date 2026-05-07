import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  beginCloudSyncDomain,
  clearCloudSyncDomain,
  clearCloudSyncStatus,
  completeCloudSyncDomain,
  failCloudSyncDomain,
  getCloudSyncStatus,
  markCloudSyncDomainPending,
} from "./cloud-sync-status";

describe("cloud sync status", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-07T09:00:00.000Z"));
    clearCloudSyncStatus();
  });

  it("tracks pending, syncing, and synced domains separately", () => {
    markCloudSyncDomainPending("favorites", { pendingCount: 2, cloudUserId: "user-1" });
    beginCloudSyncDomain("watchlists", { pendingCount: 1, cloudUserId: "user-1" });

    let snapshot = getCloudSyncStatus();
    expect(snapshot.pendingDomains).toContain("favorites");
    expect(snapshot.syncingDomains).toContain("watchlists");

    completeCloudSyncDomain("favorites", { pendingCount: 0, cloudUserId: "user-1" });
    completeCloudSyncDomain("watchlists", { pendingCount: 0, cloudUserId: "user-1" });

    snapshot = getCloudSyncStatus();
    expect(snapshot.pendingDomains).toEqual([]);
    expect(snapshot.syncingDomains).toEqual([]);
    expect(snapshot.lastSuccessfulSyncAt).toBeTypeOf("number");
    expect(snapshot.domains.favorites.phase).toBe("synced");
    expect(snapshot.domains.watchlists.phase).toBe("synced");
  });

  it("records failed domains without clearing successful ones", () => {
    completeCloudSyncDomain("watchHistory", { cloudUserId: "user-1" });
    failCloudSyncDomain("notificationPrefs", new Error("write failed"), {
      pendingCount: 1,
      cloudUserId: "user-1",
      retryable: true,
    });

    const snapshot = getCloudSyncStatus();
    expect(snapshot.failedDomains).toEqual(["notificationPrefs"]);
    expect(snapshot.domains.notificationPrefs.lastError).toBe("write failed");
    expect(snapshot.domains.watchHistory.phase).toBe("synced");
  });

  it("clears a single domain without touching the rest", () => {
    completeCloudSyncDomain("watchHistory", { cloudUserId: "user-1" });
    markCloudSyncDomainPending("userSettings", { pendingCount: 1, cloudUserId: "user-1" });

    clearCloudSyncDomain("userSettings");

    const snapshot = getCloudSyncStatus();
    expect(snapshot.domains.userSettings.phase).toBe("idle");
    expect(snapshot.domains.watchHistory.phase).toBe("synced");
  });
});
