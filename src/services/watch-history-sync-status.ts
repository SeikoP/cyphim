import { useSyncExternalStore } from "react";
import {
  beginCloudSyncDomain,
  clearCloudSyncDomain,
  completeCloudSyncDomain,
  failCloudSyncDomain,
  markCloudSyncDomainPending,
} from "./cloud-sync-status";

export type WatchHistorySyncPhase = "idle" | "pending" | "syncing" | "synced" | "enriching" | "error";

export interface WatchHistorySyncStatus {
  phase: WatchHistorySyncPhase;
  lastSuccessfulSyncAt: number | null;
  lastAttemptAt: number | null;
  lastError: string | null;
  pendingCount: number;
  enrichingKeys: string[];
  cloudUserId: string | null;
  cloudEnabled: boolean;
}

const listeners = new Set<() => void>();
const PASSIVE_SYNC_TIMESTAMP_COOLDOWN_MS = 60 * 1000;

let currentStatus: WatchHistorySyncStatus = {
  phase: "idle",
  lastSuccessfulSyncAt: null,
  lastAttemptAt: null,
  lastError: null,
  pendingCount: 0,
  enrichingKeys: [],
  cloudUserId: null,
  cloudEnabled: true,
};

function emit(): void {
  for (const listener of listeners) listener();
}

function setStatus(next: WatchHistorySyncStatus): void {
  currentStatus = next;
  emit();
}

export function beginWatchHistorySync(enrichingKeys: string[]): void {
  const nextPhase = enrichingKeys.length > 0
    ? "enriching"
    : currentStatus.pendingCount > 0 || currentStatus.phase === "error"
      ? "syncing"
      : currentStatus.phase;
  setStatus({
    phase: nextPhase,
    lastSuccessfulSyncAt: currentStatus.lastSuccessfulSyncAt,
    lastAttemptAt: Date.now(),
    lastError: null,
    pendingCount: currentStatus.pendingCount,
    enrichingKeys: [...new Set(enrichingKeys)],
    cloudUserId: currentStatus.cloudUserId,
    cloudEnabled: currentStatus.cloudEnabled,
  });
  beginCloudSyncDomain("watchHistory", {
    pendingCount: currentStatus.pendingCount,
    cloudUserId: currentStatus.cloudUserId,
    cloudEnabled: currentStatus.cloudEnabled,
  });
}

export function completeWatchHistorySync(options: { cloudUserId?: string | null; cloudEnabled?: boolean } = {}): void {
  const now = Date.now();
  const shouldKeepTimestamp = Boolean(
    currentStatus.lastSuccessfulSyncAt &&
    now - currentStatus.lastSuccessfulSyncAt < PASSIVE_SYNC_TIMESTAMP_COOLDOWN_MS
  );
  setStatus({
    phase: "synced",
    lastSuccessfulSyncAt: shouldKeepTimestamp ? currentStatus.lastSuccessfulSyncAt : now,
    lastAttemptAt: now,
    lastError: null,
    pendingCount: 0,
    enrichingKeys: [],
    cloudUserId: options.cloudUserId ?? currentStatus.cloudUserId,
    cloudEnabled: options.cloudEnabled ?? currentStatus.cloudEnabled,
  });
  completeCloudSyncDomain("watchHistory", {
    pendingCount: 0,
    cloudUserId: options.cloudUserId ?? currentStatus.cloudUserId,
    cloudEnabled: options.cloudEnabled ?? currentStatus.cloudEnabled,
  });
}

export function markWatchHistorySyncPending(options: {
  pendingCount: number;
  cloudUserId?: string | null;
  cloudEnabled?: boolean;
}): void {
  setStatus({
    ...currentStatus,
    phase: options.pendingCount > 0 ? "pending" : currentStatus.phase,
    pendingCount: Math.max(0, options.pendingCount),
    cloudUserId: options.cloudUserId ?? currentStatus.cloudUserId,
    cloudEnabled: options.cloudEnabled ?? currentStatus.cloudEnabled,
  });
  markCloudSyncDomainPending("watchHistory", {
    pendingCount: Math.max(0, options.pendingCount),
    cloudUserId: options.cloudUserId ?? currentStatus.cloudUserId,
    cloudEnabled: options.cloudEnabled ?? currentStatus.cloudEnabled,
    retryable: true,
  });
}

export function failWatchHistorySync(
  error: unknown,
  options: { pendingCount?: number; cloudUserId?: string | null; cloudEnabled?: boolean } = {}
): void {
  const message = error instanceof Error ? error.message : String(error || "Không thể đồng bộ lịch sử xem.");
  setStatus({
    ...currentStatus,
    phase: "error",
    lastAttemptAt: Date.now(),
    lastError: message,
    pendingCount: Math.max(0, options.pendingCount ?? currentStatus.pendingCount),
    enrichingKeys: [],
    cloudUserId: options.cloudUserId ?? currentStatus.cloudUserId,
    cloudEnabled: options.cloudEnabled ?? currentStatus.cloudEnabled,
  });
  failCloudSyncDomain("watchHistory", error, {
    pendingCount: Math.max(0, options.pendingCount ?? currentStatus.pendingCount),
    cloudUserId: options.cloudUserId ?? currentStatus.cloudUserId,
    cloudEnabled: options.cloudEnabled ?? currentStatus.cloudEnabled,
    retryable: true,
  });
}

export function clearWatchHistorySyncStatus(): void {
  setStatus({
    phase: "idle",
    lastSuccessfulSyncAt: null,
    lastAttemptAt: null,
    lastError: null,
    pendingCount: 0,
    enrichingKeys: [],
    cloudUserId: null,
    cloudEnabled: true,
  });
  clearCloudSyncDomain("watchHistory");
}

export function clearWatchHistoryEnrichment(): void {
  setStatus({
    ...currentStatus,
    phase: currentStatus.phase === "enriching"
      ? currentStatus.pendingCount > 0 ? "pending" : "synced"
      : currentStatus.phase,
    enrichingKeys: [],
  });
}

export function getWatchHistorySyncStatus(): WatchHistorySyncStatus {
  return currentStatus;
}

export function subscribeWatchHistorySyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useWatchHistorySyncStatus(): WatchHistorySyncStatus {
  return useSyncExternalStore(
    subscribeWatchHistorySyncStatus,
    getWatchHistorySyncStatus,
    getWatchHistorySyncStatus
  );
}
