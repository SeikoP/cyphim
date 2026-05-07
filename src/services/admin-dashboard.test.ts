import { describe, expect, it } from "vitest";
import { buildAdminDashboardSnapshot } from "./admin-dashboard";
import type { CloudSyncStatusSnapshot } from "./cloud-sync-status";
import type { OfflineDownloadItem } from "./offline-downloads";
import type { AppRuntimeStatus } from "../runtime/status/runtime-status";

function createCloudSnapshot(overrides: Partial<CloudSyncStatusSnapshot> = {}): CloudSyncStatusSnapshot {
  const domainStatus = {
    phase: "synced" as const,
    lastSuccessfulSyncAt: 1000,
    lastAttemptAt: 1000,
    lastError: null,
    pendingCount: 0,
    cloudUserId: "user-1",
    cloudEnabled: true,
    retryable: false,
  };

  return {
    domains: {
      watchHistory: domainStatus,
      favorites: domainStatus,
      userSettings: domainStatus,
      notificationPrefs: domainStatus,
      watchlists: domainStatus,
    },
    lastSuccessfulSyncAt: 1000,
    syncingDomains: [],
    pendingDomains: [],
    failedDomains: [],
    ...overrides,
  };
}

function createRuntimeStatus(overrides: Partial<AppRuntimeStatus> = {}): AppRuntimeStatus {
  return {
    config: {
      mode: "tauri",
      device: "desktop",
      uiProfile: "default",
      requiredEnvKeys: [],
      missingEnvKeys: [],
      cloudEnabled: true,
      tmdbEnabled: true,
      ophimBaseUrl: "https://ophim1.com",
      offlineResolverUrl: null,
      offlineDownloadProvider: "desktop-local",
      deferredServices: false,
      reducedMotionAndroid: false,
      androidExternalDownloadSupported: false,
      androidRequiresExternalPlayback: false,
      androidDirectDownloadOnly: false,
    },
    capabilities: {
      tauri: true,
      notifications: true,
      offlineDownload: true,
      offlineLocalPipeline: true,
      offlineAndroidNative: false,
      offlineServerPipeline: false,
      directHls: true,
      nativeHls: false,
      localStorage: true,
      compactUi: false,
      deferredServices: false,
      reducedMotion: false,
    },
    issues: [],
    warningMessage: null,
    initializedAt: 1000,
    ...overrides,
  };
}

describe("admin dashboard snapshot", () => {
  it("builds an operational snapshot from healthy runtime inputs", () => {
    const snapshot = buildAdminDashboardSnapshot({
      runtimeStatus: createRuntimeStatus(),
      cloudSyncStatus: createCloudSnapshot(),
      downloads: [],
      now: 2000,
    });

    expect(snapshot.healthScore).toBe(100);
    expect(snapshot.healthLabel).toBe("Hệ thống ổn định");
    expect(snapshot.metrics.find((metric) => metric.id === "cloud")?.severity).toBe("ok");
    expect(snapshot.syncRows.every((row) => row.severity === "ok")).toBe(true);
  });

  it("surfaces runtime, sync, and offline problems as incidents", () => {
    const failedDownload = {
      id: "download-1",
      movieSlug: "movie",
      movieName: "Movie",
      episodeName: "Episode 1",
      sourceUrl: "https://example.test/master.m3u8",
      sourceType: "embed",
      kind: "hls",
      status: "failed",
      progressLabel: "Failed",
      createdAt: 1000,
      updatedAt: 1000,
    } satisfies OfflineDownloadItem;
    const failedDomain = {
      phase: "failed" as const,
      lastSuccessfulSyncAt: null,
      lastAttemptAt: 1200,
      lastError: "write failed",
      pendingCount: 1,
      cloudUserId: "user-1",
      cloudEnabled: true,
      retryable: true,
    };

    const snapshot = buildAdminDashboardSnapshot({
      runtimeStatus: createRuntimeStatus({
        issues: [{ code: "hls-unavailable", severity: "warning", message: "HLS unavailable" }],
      }),
      cloudSyncStatus: createCloudSnapshot({
        domains: {
          ...createCloudSnapshot().domains,
          watchHistory: failedDomain,
        },
        failedDomains: ["watchHistory"],
      }),
      downloads: [failedDownload],
      now: 5000,
    });

    expect(snapshot.healthScore).toBeLessThan(100);
    expect(snapshot.healthSeverity).toBe("critical");
    expect(snapshot.incidents.map((incident) => incident.title)).toContain("hls-unavailable");
    expect(snapshot.incidents.map((incident) => incident.detail)).toContain("write failed");
    expect(snapshot.metrics.find((metric) => metric.id === "offline")?.severity).toBe("warning");
  });
});
