import type { NativeProgressCheckpoint, NativeProgressTrackingState } from "./native-progress";

export function resolveNativeRecoveryCheckpoint(
  state: NativeProgressTrackingState
): NativeProgressCheckpoint | null {
  const lastCheckpoint = state.lastCheckpoint;
  const position = Math.max(
    lastCheckpoint?.position ?? 0,
    state.checkpointState.lastLocalPosition,
    state.checkpointState.highestResumePosition
  );
  const duration = Math.max(lastCheckpoint?.duration ?? 0, state.lastKnownDuration);

  if (position <= 0 && duration <= 0) return null;
  return { position, duration, ended: false, reason: "close" };
}
