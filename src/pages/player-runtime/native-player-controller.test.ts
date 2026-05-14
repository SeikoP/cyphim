import { describe, expect, it } from "vitest";
import type { NativeProgressTrackingState } from "./native-progress";
import { resolveNativeRecoveryCheckpoint } from "./native-player-controller";

function createTrackingState(patch: Partial<NativeProgressTrackingState> = {}): NativeProgressTrackingState {
  return {
    checkpointState: {
      lastLocalSaveAt: 0,
      lastLocalPosition: 0,
      lastCloudSaveAt: 0,
      lastCloudPosition: 0,
      highestResumePosition: 0,
      cloudWriteInFlight: false,
    },
    lastKnownDuration: 0,
    lastCheckpoint: null,
    ...patch,
  };
}

describe("native player controller", () => {
  it("builds a stalled close checkpoint from the highest known native position", () => {
    const state = createTrackingState({
      checkpointState: {
        lastLocalSaveAt: 1,
        lastLocalPosition: 75,
        lastCloudSaveAt: 0,
        lastCloudPosition: 0,
        highestResumePosition: 80,
        cloudWriteInFlight: false,
      },
      lastKnownDuration: 1200,
      lastCheckpoint: { position: 60, duration: 0 },
    });

    expect(resolveNativeRecoveryCheckpoint(state)).toEqual({
      position: 80,
      duration: 1200,
      ended: false,
      reason: "close",
    });
  });

  it("does not create a stalled close checkpoint without any native progress", () => {
    expect(resolveNativeRecoveryCheckpoint(createTrackingState())).toBeNull();
  });
});
