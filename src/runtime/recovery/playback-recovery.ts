import { clearPlaybackCaches } from "../../services/cache-manager";
import { safeLocalStorageGet, safeLocalStorageRemove, safeLocalStorageSet } from "../storage/local-store";

const PLAYBACK_RECOVERY_KEY = "cyphim_playback_recovery_v1";
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
const FAILURE_THRESHOLD = 3;

interface PlaybackRecoveryEntry {
  count: number;
  lastFailureAt: number;
  lastReason: string;
}

type PlaybackRecoveryMap = Record<string, PlaybackRecoveryEntry>;

function getRecoveryMap(): PlaybackRecoveryMap {
  return safeLocalStorageGet<PlaybackRecoveryMap>(PLAYBACK_RECOVERY_KEY, {});
}

function setRecoveryMap(map: PlaybackRecoveryMap): void {
  safeLocalStorageSet(PLAYBACK_RECOVERY_KEY, map);
}

export function buildPlaybackRecoveryKey(movieSlug: string, episodeName: string, serverName: string): string {
  return `${movieSlug || "unknown"}::${episodeName || "episode"}::${serverName || "server"}`;
}

export function registerPlaybackFailure(recoveryKey: string, reason: string): { shouldRecover: boolean; count: number } {
  const map = getRecoveryMap();
  const now = Date.now();
  const current = map[recoveryKey];

  const nextCount =
    current && now - current.lastFailureAt <= FAILURE_WINDOW_MS
      ? current.count + 1
      : 1;

  map[recoveryKey] = {
    count: nextCount,
    lastFailureAt: now,
    lastReason: reason,
  };
  setRecoveryMap(map);

  if (nextCount >= FAILURE_THRESHOLD) {
    clearPlaybackCaches();
    delete map[recoveryKey];
    setRecoveryMap(map);
    return { shouldRecover: true, count: nextCount };
  }

  return { shouldRecover: false, count: nextCount };
}

export function clearPlaybackRecoveryRecord(recoveryKey: string): void {
  const map = getRecoveryMap();
  if (!map[recoveryKey]) return;
  delete map[recoveryKey];
  setRecoveryMap(map);
}

export function resetPlaybackRecoveryState(): void {
  safeLocalStorageRemove(PLAYBACK_RECOVERY_KEY);
}

export function getPlaybackRecoverySnapshot(): PlaybackRecoveryMap {
  return getRecoveryMap();
}
