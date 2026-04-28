import { useSyncExternalStore } from "react";

export type WatchHistorySyncPhase = "idle" | "synced" | "enriching";

export interface WatchHistorySyncStatus {
  phase: WatchHistorySyncPhase;
  lastSuccessfulSyncAt: number | null;
  enrichingKeys: string[];
}

const listeners = new Set<() => void>();

let currentStatus: WatchHistorySyncStatus = {
  phase: "idle",
  lastSuccessfulSyncAt: null,
  enrichingKeys: [],
};

function emit(): void {
  for (const listener of listeners) listener();
}

function setStatus(next: WatchHistorySyncStatus): void {
  currentStatus = next;
  emit();
}

export function beginWatchHistorySync(enrichingKeys: string[]): void {
  setStatus({
    phase: enrichingKeys.length > 0 ? "enriching" : currentStatus.phase,
    lastSuccessfulSyncAt: currentStatus.lastSuccessfulSyncAt,
    enrichingKeys: [...new Set(enrichingKeys)],
  });
}

export function completeWatchHistorySync(): void {
  setStatus({
    phase: "synced",
    lastSuccessfulSyncAt: Date.now(),
    enrichingKeys: [],
  });
}

export function clearWatchHistorySyncStatus(): void {
  setStatus({
    phase: "idle",
    lastSuccessfulSyncAt: null,
    enrichingKeys: [],
  });
}

export function clearWatchHistoryEnrichment(): void {
  setStatus({
    ...currentStatus,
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
