import type { ContinueWatchingItem } from "../../services/library";
import { shouldApplyResolvedResume, shouldRetryPendingResume } from "../player-playback";
import { pickNewestProgress } from "./utils";

export interface PlaybackProgressSnapshot {
  currentTime: number;
  duration: number;
  resumeTime: number;
}

export interface ResumeController {
  reset: (routeResumeAt: number) => void;
  getPendingResume: () => number;
  clearPendingResume: () => void;
  queueResolvedResume: (options: {
    candidateResumeTime: number;
    currentPlaybackTime: number;
    duration: number;
  }) => boolean;
  applyToVideo: (video: HTMLVideoElement | null, onApplied?: (time: number) => void) => boolean;
  markUserSeek: (nextTime: number) => void;
  resolveNewestProgress: (routeResumeAt: number, localItem: ContinueWatchingItem | null, cloudItem: ContinueWatchingItem | null) => ContinueWatchingItem | null;
  getLatestProgress: () => PlaybackProgressSnapshot;
  setLatestProgress: (snapshot: PlaybackProgressSnapshot) => void;
  getLastSavedTime: () => number;
  setLastSavedTime: (value: number) => void;
  getLastPersistedResume: () => number;
  setLastPersistedResume: (value: number) => void;
  getLastCloudSyncTime: () => number;
  setLastCloudSyncTime: (value: number) => void;
}

export function createResumeController(): ResumeController {
  let pendingResumeAt = 0;
  let latestProgress: PlaybackProgressSnapshot = { currentTime: 0, duration: 0, resumeTime: 0 };
  let lastSavedTime = 0;
  let lastPersistedResume = 0;
  let lastCloudSyncTime = 0;

  return {
    reset(routeResumeAt) {
      const nextResume = routeResumeAt > 0 ? routeResumeAt : 0;
      pendingResumeAt = nextResume;
      latestProgress = { currentTime: nextResume, duration: 0, resumeTime: nextResume };
      lastSavedTime = 0;
      lastPersistedResume = nextResume;
      lastCloudSyncTime = nextResume;
    },
    getPendingResume: () => pendingResumeAt,
    clearPendingResume() {
      pendingResumeAt = 0;
    },
    queueResolvedResume(options) {
      if (!shouldApplyResolvedResume({
        candidateResumeTime: options.candidateResumeTime,
        currentPlaybackTime: options.currentPlaybackTime,
        latestKnownProgressTime: latestProgress.currentTime,
      })) {
        return false;
      }

      pendingResumeAt = options.candidateResumeTime;
      latestProgress = {
        currentTime: options.candidateResumeTime,
        duration: options.duration,
        resumeTime: options.candidateResumeTime,
      };
      lastPersistedResume = options.candidateResumeTime;
      return true;
    },
    applyToVideo(video, onApplied) {
      if (!video) return false;
      if (!(pendingResumeAt > 0)) return false;
      if (!Number.isFinite(video.duration) || video.duration <= 0) return false;

      const safeTarget = Math.min(pendingResumeAt, Math.max(0, video.duration - 2));
      if (!(safeTarget > 0)) {
        pendingResumeAt = 0;
        return false;
      }

      const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      if (!shouldRetryPendingResume({
        candidateResumeTime: pendingResumeAt,
        currentPlaybackTime: currentTime,
        duration: video.duration,
      })) {
        pendingResumeAt = 0;
        return false;
      }

      try {
        video.currentTime = safeTarget;
        latestProgress = {
          currentTime: safeTarget,
          duration: Math.max(latestProgress.duration, video.duration),
          resumeTime: safeTarget,
        };
        lastPersistedResume = safeTarget;
        onApplied?.(safeTarget);
        return true;
      } catch {
        return false;
      }
    },
    markUserSeek(nextTime) {
      pendingResumeAt = 0;
      latestProgress = {
        ...latestProgress,
        currentTime: nextTime,
        resumeTime: Math.max(latestProgress.resumeTime, nextTime),
      };
    },
    resolveNewestProgress(routeResumeAt, localItem, cloudItem) {
      return pickNewestProgress(routeResumeAt, localItem, cloudItem);
    },
    getLatestProgress: () => latestProgress,
    setLatestProgress(snapshot) {
      latestProgress = snapshot;
    },
    getLastSavedTime: () => lastSavedTime,
    setLastSavedTime(value) {
      lastSavedTime = value;
    },
    getLastPersistedResume: () => lastPersistedResume,
    setLastPersistedResume(value) {
      lastPersistedResume = value;
    },
    getLastCloudSyncTime: () => lastCloudSyncTime,
    setLastCloudSyncTime(value) {
      lastCloudSyncTime = value;
    },
  };
}
