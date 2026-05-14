import { clearActiveWatchProgressSession, createWatchProgressSessionId, recordWatchProgress } from "./cloud";
import { upsertContinueWatching, type ContinueWatchingItem } from "./library";

export const WATCH_PROGRESS_LOCAL_SAVE_INTERVAL_SECONDS = 5;
export const WATCH_PROGRESS_CLOUD_SYNC_INTERVAL_SECONDS = 20;

export interface WatchProgressCheckpointState {
  lastLocalSaveAt: number;
  lastLocalPosition: number;
  lastCloudSaveAt: number;
  lastCloudPosition: number;
  highestResumePosition: number;
  cloudWriteInFlight: boolean;
}

export interface PersistWatchProgressCheckpointOptions {
  force?: boolean;
  forceKeep?: boolean;
  forceCloud?: boolean;
  sessionId?: string;
  allowProgressReset?: boolean;
  now?: number;
}

export interface WatchProgressPersistResult {
  savedLocal: boolean;
  attemptedCloud: boolean;
  cloudSynced: boolean;
  cloudError?: unknown;
}

export function createWatchProgressCheckpointState(): WatchProgressCheckpointState {
  return {
    lastLocalSaveAt: 0,
    lastLocalPosition: 0,
    lastCloudSaveAt: 0,
    lastCloudPosition: 0,
    highestResumePosition: 0,
    cloudWriteInFlight: false,
  };
}

export function resetWatchProgressCheckpointState(state: WatchProgressCheckpointState): void {
  state.lastLocalSaveAt = 0;
  state.lastLocalPosition = 0;
  state.lastCloudSaveAt = 0;
  state.lastCloudPosition = 0;
  state.highestResumePosition = 0;
  state.cloudWriteInFlight = false;
}

export function createWatchProgressWriterSessionId(): string {
  return createWatchProgressSessionId();
}

export function clearWatchProgressWriterSession(sessionId?: string): void {
  clearActiveWatchProgressSession(sessionId);
}

function createPersistResult(patch: Partial<WatchProgressPersistResult> = {}): WatchProgressPersistResult {
  return {
    savedLocal: false,
    attemptedCloud: false,
    cloudSynced: false,
    ...patch,
  };
}

function buildMonotonicWatchItem(
  item: ContinueWatchingItem,
  state: WatchProgressCheckpointState,
  options: PersistWatchProgressCheckpointOptions
): ContinueWatchingItem {
  const incomingResume = Math.max(item.currentTime, item.resumeTime ?? 0);
  const resumeTime = Math.max(incomingResume, state.highestResumePosition);
  state.highestResumePosition = resumeTime;

  return {
    ...item,
    sessionId: options.sessionId || item.sessionId,
    resumeTime,
    currentTime: Math.max(item.currentTime, resumeTime),
  };
}

function shouldSaveLocalCheckpoint(
  currentTime: number,
  state: WatchProgressCheckpointState,
  options: PersistWatchProgressCheckpointOptions,
  now: number
): boolean {
  const localDelta = Math.abs(currentTime - state.lastLocalPosition);
  return (
    options.force ||
    options.forceCloud ||
    state.lastLocalSaveAt <= 0 ||
    (!state.cloudWriteInFlight && state.lastCloudSaveAt <= 0) ||
    localDelta >= WATCH_PROGRESS_LOCAL_SAVE_INTERVAL_SECONDS ||
    now - state.lastLocalSaveAt >= WATCH_PROGRESS_LOCAL_SAVE_INTERVAL_SECONDS * 1000
  );
}

function shouldSaveCloudCheckpoint(
  currentTime: number,
  state: WatchProgressCheckpointState,
  options: PersistWatchProgressCheckpointOptions,
  now: number
): boolean {
  if (options.forceCloud) {
    return true;
  }
  const cloudDelta = Math.abs(currentTime - state.lastCloudPosition);
  return (
    !state.cloudWriteInFlight &&
    (
      options.force ||
      state.lastCloudSaveAt <= 0 ||
      cloudDelta >= WATCH_PROGRESS_CLOUD_SYNC_INTERVAL_SECONDS ||
      now - state.lastCloudSaveAt >= WATCH_PROGRESS_CLOUD_SYNC_INTERVAL_SECONDS * 1000
    )
  );
}

async function syncWatchProgressToCloud(
  item: ContinueWatchingItem,
  state: WatchProgressCheckpointState,
  options: PersistWatchProgressCheckpointOptions,
  currentTime: number,
  now: number
): Promise<WatchProgressPersistResult> {
  state.cloudWriteInFlight = true;
  try {
    await recordWatchProgress(item, {
      forceCloud: true,
      forceKeep: options.forceKeep,
      sessionId: options.sessionId || item.sessionId,
      ...(options.allowProgressReset ? { allowProgressReset: true } : {}),
    });
    state.lastCloudSaveAt = now;
    state.lastCloudPosition = currentTime;
    return createPersistResult({ savedLocal: true, attemptedCloud: true, cloudSynced: true });
  } catch (cloudError) {
    return createPersistResult({ savedLocal: true, attemptedCloud: true, cloudError });
  } finally {
    state.cloudWriteInFlight = false;
  }
}

export async function persistWatchProgressCheckpoint(
  item: ContinueWatchingItem,
  state: WatchProgressCheckpointState,
  options: PersistWatchProgressCheckpointOptions = {}
): Promise<WatchProgressPersistResult> {
  const now = options.now ?? Date.now();
  const normalizedItem = buildMonotonicWatchItem(item, state, options);
  const currentTime = Math.max(normalizedItem.currentTime, normalizedItem.resumeTime ?? 0);
  if (!shouldSaveLocalCheckpoint(currentTime, state, options, now)) return createPersistResult();

  state.lastLocalSaveAt = now;
  state.lastLocalPosition = currentTime;
  upsertContinueWatching(normalizedItem, {
    forceKeep: options.forceKeep,
    ...(options.allowProgressReset ? { allowProgressReset: true } : {}),
  });

  return shouldSaveCloudCheckpoint(currentTime, state, options, now)
    ? syncWatchProgressToCloud(normalizedItem, state, options, currentTime, now)
    : createPersistResult({ savedLocal: true });
}
