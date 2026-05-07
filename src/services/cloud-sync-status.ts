import { useSyncExternalStore } from "react";

export type CloudSyncDomain =
  | "watchHistory"
  | "favorites"
  | "userSettings"
  | "notificationPrefs"
  | "watchlists";

export type CloudSyncDomainPhase = "idle" | "pending" | "syncing" | "synced" | "failed";

export interface CloudSyncDomainStatus {
  phase: CloudSyncDomainPhase;
  lastSuccessfulSyncAt: number | null;
  lastAttemptAt: number | null;
  lastError: string | null;
  pendingCount: number;
  cloudUserId: string | null;
  cloudEnabled: boolean;
  retryable: boolean;
}

export interface CloudSyncStatusSnapshot {
  domains: Record<CloudSyncDomain, CloudSyncDomainStatus>;
  lastSuccessfulSyncAt: number | null;
  syncingDomains: CloudSyncDomain[];
  pendingDomains: CloudSyncDomain[];
  failedDomains: CloudSyncDomain[];
}

interface CloudSyncDomainPatch {
  pendingCount?: number;
  cloudUserId?: string | null;
  cloudEnabled?: boolean;
  retryable?: boolean;
}

const listeners = new Set<() => void>();
const PASSIVE_SYNC_TIMESTAMP_COOLDOWN_MS = 60 * 1000;
const ALL_DOMAINS: CloudSyncDomain[] = [
  "watchHistory",
  "favorites",
  "userSettings",
  "notificationPrefs",
  "watchlists",
];

function createEmptyDomainStatus(): CloudSyncDomainStatus {
  return {
    phase: "idle",
    lastSuccessfulSyncAt: null,
    lastAttemptAt: null,
    lastError: null,
    pendingCount: 0,
    cloudUserId: null,
    cloudEnabled: true,
    retryable: false,
  };
}

let currentStatus: Record<CloudSyncDomain, CloudSyncDomainStatus> = {
  watchHistory: createEmptyDomainStatus(),
  favorites: createEmptyDomainStatus(),
  userSettings: createEmptyDomainStatus(),
  notificationPrefs: createEmptyDomainStatus(),
  watchlists: createEmptyDomainStatus(),
};
let cachedSnapshot: CloudSyncStatusSnapshot = {
  domains: currentStatus,
  lastSuccessfulSyncAt: null,
  syncingDomains: [],
  pendingDomains: [],
  failedDomains: [],
};

function emit(): void {
  for (const listener of listeners) listener();
}

function getDomainStatus(domain: CloudSyncDomain): CloudSyncDomainStatus {
  return currentStatus[domain];
}

function setDomainStatus(domain: CloudSyncDomain, next: CloudSyncDomainStatus): void {
  currentStatus = {
    ...currentStatus,
    [domain]: next,
  };
  cachedSnapshot = buildSnapshot(currentStatus);
  emit();
}

function normalizePendingCount(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.max(0, value)
    : fallback;
}

function normalizeError(error: unknown, fallback: string): string {
  return error instanceof Error
    ? error.message
    : String((error as { message?: unknown } | null)?.message || error || fallback);
}

function getNextTimestamp(previous: number | null, now: number): number {
  return previous && now - previous < PASSIVE_SYNC_TIMESTAMP_COOLDOWN_MS ? previous : now;
}

export function beginCloudSyncDomain(domain: CloudSyncDomain, patch: CloudSyncDomainPatch = {}): void {
  const current = getDomainStatus(domain);
  const pendingCount = normalizePendingCount(patch.pendingCount, current.pendingCount);
  setDomainStatus(domain, {
    phase: "syncing",
    lastSuccessfulSyncAt: current.lastSuccessfulSyncAt,
    lastAttemptAt: Date.now(),
    lastError: null,
    pendingCount,
    cloudUserId: patch.cloudUserId ?? current.cloudUserId,
    cloudEnabled: patch.cloudEnabled ?? current.cloudEnabled,
    retryable: false,
  });
}

export function markCloudSyncDomainPending(domain: CloudSyncDomain, patch: CloudSyncDomainPatch = {}): void {
  const current = getDomainStatus(domain);
  const pendingCount = normalizePendingCount(patch.pendingCount, current.pendingCount);
  setDomainStatus(domain, {
    ...current,
    phase: pendingCount > 0 ? "pending" : current.phase,
    pendingCount,
    cloudUserId: patch.cloudUserId ?? current.cloudUserId,
    cloudEnabled: patch.cloudEnabled ?? current.cloudEnabled,
    retryable: patch.retryable ?? current.retryable,
  });
}

export function completeCloudSyncDomain(domain: CloudSyncDomain, patch: CloudSyncDomainPatch = {}): void {
  const current = getDomainStatus(domain);
  const now = Date.now();
  setDomainStatus(domain, {
    phase: "synced",
    lastSuccessfulSyncAt: getNextTimestamp(current.lastSuccessfulSyncAt, now),
    lastAttemptAt: now,
    lastError: null,
    pendingCount: normalizePendingCount(patch.pendingCount, 0),
    cloudUserId: patch.cloudUserId ?? current.cloudUserId,
    cloudEnabled: patch.cloudEnabled ?? current.cloudEnabled,
    retryable: false,
  });
}

export function failCloudSyncDomain(
  domain: CloudSyncDomain,
  error: unknown,
  patch: CloudSyncDomainPatch = {}
): void {
  const current = getDomainStatus(domain);
  setDomainStatus(domain, {
    ...current,
    phase: "failed",
    lastAttemptAt: Date.now(),
    lastError: normalizeError(error, "Không thể đồng bộ cloud."),
    pendingCount: normalizePendingCount(patch.pendingCount, current.pendingCount),
    cloudUserId: patch.cloudUserId ?? current.cloudUserId,
    cloudEnabled: patch.cloudEnabled ?? current.cloudEnabled,
    retryable: patch.retryable ?? true,
  });
}

export function clearCloudSyncStatus(): void {
  currentStatus = {
    watchHistory: createEmptyDomainStatus(),
    favorites: createEmptyDomainStatus(),
    userSettings: createEmptyDomainStatus(),
    notificationPrefs: createEmptyDomainStatus(),
    watchlists: createEmptyDomainStatus(),
  };
  cachedSnapshot = buildSnapshot(currentStatus);
  emit();
}

export function clearCloudSyncDomain(domain: CloudSyncDomain): void {
  setDomainStatus(domain, createEmptyDomainStatus());
}

function buildSnapshot(domains: Record<CloudSyncDomain, CloudSyncDomainStatus>): CloudSyncStatusSnapshot {
  const statuses = ALL_DOMAINS.map((domain) => ({ domain, status: domains[domain] }));
  const lastSuccessfulSyncAt = statuses.reduce<number | null>((latest, entry) => {
    const value = entry.status.lastSuccessfulSyncAt;
    if (!value) return latest;
    return latest ? Math.max(latest, value) : value;
  }, null);

  return {
    domains,
    lastSuccessfulSyncAt,
    syncingDomains: statuses.filter((entry) => entry.status.phase === "syncing").map((entry) => entry.domain),
    pendingDomains: statuses.filter((entry) => entry.status.pendingCount > 0 || entry.status.phase === "pending").map((entry) => entry.domain),
    failedDomains: statuses.filter((entry) => entry.status.phase === "failed").map((entry) => entry.domain),
  };
}

export function getCloudSyncStatus(): CloudSyncStatusSnapshot {
  return cachedSnapshot;
}

export function subscribeCloudSyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useCloudSyncStatus(): CloudSyncStatusSnapshot {
  return useSyncExternalStore(
    subscribeCloudSyncStatus,
    getCloudSyncStatus,
    getCloudSyncStatus
  );
}
