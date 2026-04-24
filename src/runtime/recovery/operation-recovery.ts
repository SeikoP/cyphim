import { useSyncExternalStore } from "react";

export type RuntimeRecoveryOperation = "cloud-sync" | "offline-download";

export interface RuntimeRecoveryState {
  operation: RuntimeRecoveryOperation;
  failures: number;
  lastError: string | null;
  lastFailureAt: number | null;
  lastRecoveredAt: number | null;
}

type RecoveryStore = Record<RuntimeRecoveryOperation, RuntimeRecoveryState>;

const listeners = new Set<() => void>();

const state: RecoveryStore = {
  "cloud-sync": {
    operation: "cloud-sync",
    failures: 0,
    lastError: null,
    lastFailureAt: null,
    lastRecoveredAt: null,
  },
  "offline-download": {
    operation: "offline-download",
    failures: 0,
    lastError: null,
    lastFailureAt: null,
    lastRecoveredAt: null,
  },
};
let currentRecoverySnapshot: RuntimeRecoveryState[] = Object.values(state);

function rebuildRecoverySnapshot(): void {
  currentRecoverySnapshot = Object.values(state);
}

function emit(): void {
  rebuildRecoverySnapshot();
  for (const listener of listeners) listener();
}

export function registerOperationFailure(operation: RuntimeRecoveryOperation, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  state[operation] = {
    ...state[operation],
    failures: state[operation].failures + 1,
    lastError: message,
    lastFailureAt: Date.now(),
  };
  emit();
}

export function registerOperationRecovery(operation: RuntimeRecoveryOperation): void {
  state[operation] = {
    ...state[operation],
    failures: 0,
    lastError: null,
    lastRecoveredAt: Date.now(),
  };
  emit();
}

export function resetOperationRecoveryState(): void {
  state["cloud-sync"] = {
    operation: "cloud-sync",
    failures: 0,
    lastError: null,
    lastFailureAt: null,
    lastRecoveredAt: null,
  };
  state["offline-download"] = {
    operation: "offline-download",
    failures: 0,
    lastError: null,
    lastFailureAt: null,
    lastRecoveredAt: null,
  };
  emit();
}

export function getOperationRecoverySnapshot(): RuntimeRecoveryState[] {
  return currentRecoverySnapshot;
}

export function subscribeOperationRecovery(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useOperationRecoveryStatus(): RuntimeRecoveryState[] {
  return useSyncExternalStore(subscribeOperationRecovery, getOperationRecoverySnapshot, getOperationRecoverySnapshot);
}
