import type { RuntimeNativePlayerCheckpoint } from "../../runtime/api/types";
import {
  clearWatchProgressWriterSession,
  createWatchProgressCheckpointState,
  persistWatchProgressCheckpoint,
  resetWatchProgressCheckpointState,
  type WatchProgressCheckpointState,
  type WatchProgressPersistResult,
} from "../../services/watch-progress";
import type { ContinueWatchingItem } from "../../services/library";

export type NativeWatchSession = Omit<ContinueWatchingItem, "currentTime" | "resumeTime" | "duration" | "updatedAt"> & {
  allowProgressReset?: boolean;
};

export interface NativeProgressTrackingState {
  checkpointState: WatchProgressCheckpointState;
  lastKnownDuration: number;
  lastCheckpoint: { position: number; duration: number } | null;
}

export type NativeProgressCheckpoint = Pick<RuntimeNativePlayerCheckpoint, "position" | "duration" | "ended"> &
  Partial<Pick<RuntimeNativePlayerCheckpoint, "reason">>;

export function createNativeProgressTrackingState(): NativeProgressTrackingState {
  return {
    checkpointState: createWatchProgressCheckpointState(),
    lastKnownDuration: 0,
    lastCheckpoint: null,
  };
}

export function resetNativeProgressTrackingState(state: NativeProgressTrackingState): void {
  resetWatchProgressCheckpointState(state.checkpointState);
  state.lastKnownDuration = 0;
  state.lastCheckpoint = null;
}

export function clearNativeProgressSession(session?: NativeWatchSession | null): void {
  if (session?.sessionId) {
    clearWatchProgressWriterSession(session.sessionId);
  }
}

function shouldForceCloudFlush(checkpoint: NativeProgressCheckpoint, options?: { force?: boolean }): boolean {
  return Boolean(
    options?.force ||
    checkpoint.ended ||
    checkpoint.reason === "pause" ||
    checkpoint.reason === "close" ||
    checkpoint.reason === "ended" ||
    checkpoint.reason === "error"
  );
}

export function reconcileNativeCheckpoint(
  checkpoint: NativeProgressCheckpoint,
  state: NativeProgressTrackingState
): { position: number; duration: number } {
  const position = Math.max(0, checkpoint.position, state.checkpointState.lastLocalPosition || 0, state.lastCheckpoint?.position ?? 0);
  const duration = Math.max(0, checkpoint.duration, state.lastKnownDuration);

  if (duration > 0) {
    state.lastKnownDuration = duration;
  }

  if (position > 0 || duration > 0) {
    state.lastCheckpoint = { position, duration };
  }

  return { position, duration };
}

export function buildNativeWatchItem(
  session: NativeWatchSession,
  currentTime: number,
  duration: number,
  state: NativeProgressTrackingState
): ContinueWatchingItem {
  const safeCurrentTime = Math.max(0, currentTime, state.checkpointState.highestResumePosition);
  const safeDuration = Math.max(0, duration, state.lastKnownDuration);
  if (safeDuration > 0) {
    state.lastKnownDuration = safeDuration;
  }

  return {
    ...session,
    currentTime: safeCurrentTime,
    resumeTime: safeCurrentTime,
    duration: safeDuration,
    updatedAt: Date.now(),
  };
}

export async function persistNativePlaybackProgress(
  checkpoint: NativeProgressCheckpoint,
  state: NativeProgressTrackingState,
  session: NativeWatchSession | null | undefined,
  options?: { force?: boolean }
): Promise<WatchProgressPersistResult | null> {
  if (!session) return null;

  const reconciled = reconcileNativeCheckpoint(checkpoint, state);
  const shouldForceFlush = shouldForceCloudFlush(checkpoint, options);
  const item = buildNativeWatchItem(session, reconciled.position, reconciled.duration, state);

  return persistWatchProgressCheckpoint(item, state.checkpointState, {
    force: shouldForceFlush,
    forceCloud: shouldForceFlush,
    forceKeep: shouldForceFlush && !checkpoint.ended,
    sessionId: item.sessionId,
    allowProgressReset: Boolean(session.allowProgressReset) && state.checkpointState.lastLocalSaveAt <= 0,
  });
}
