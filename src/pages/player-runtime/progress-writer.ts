import type { ContinueWatchingItem } from "../../services/library";
import {
  clearWatchProgressWriterSession,
  createWatchProgressCheckpointState,
  createWatchProgressWriterSessionId,
  persistWatchProgressCheckpoint,
  WATCH_PROGRESS_LOCAL_SAVE_INTERVAL_SECONDS,
  type WatchProgressPersistResult,
} from "../../services/watch-progress";
import type { PlaybackProgressSnapshot, ResumeController } from "./resume-controller";

interface CreatePlaybackProgressWriterOptions {
  controller: ResumeController;
  createPayload: (currentTime: number, duration: number, resumeTime: number) => ContinueWatchingItem | null;
}

interface PlaybackProgressPersistOptions {
  forceKeep?: boolean;
  forceCloud?: boolean;
  allowProgressReset?: boolean;
}

export function createPlaybackProgressWriter(options: CreatePlaybackProgressWriterOptions) {
  const { controller, createPayload } = options;
  const sessionId = createWatchProgressWriterSessionId();
  const checkpointState = createWatchProgressCheckpointState();

  const persistSnapshot = (
    snapshot: PlaybackProgressSnapshot,
    persistOptions?: PlaybackProgressPersistOptions
  ): Promise<WatchProgressPersistResult> | null => {
    const currentTime = Math.max(0, snapshot.currentTime);
    const duration = Math.max(0, snapshot.duration);
    const resumeTime = Math.max(snapshot.resumeTime, controller.getLastPersistedResume(), currentTime);
    const payload = createPayload(currentTime, duration, resumeTime);
    if (!payload) return null;

    controller.setLatestProgress({ currentTime, duration, resumeTime });
    controller.setLastPersistedResume(resumeTime);
    return persistWatchProgressCheckpoint(payload, checkpointState, {
      force: persistOptions?.forceKeep || persistOptions?.forceCloud,
      forceCloud: persistOptions?.forceCloud,
      forceKeep: persistOptions?.forceKeep,
      sessionId,
      ...(persistOptions?.allowProgressReset ? { allowProgressReset: true } : {}),
    });
  };

  const persist = (
    video: HTMLVideoElement | null,
    persistOptions?: PlaybackProgressPersistOptions
  ): Promise<WatchProgressPersistResult> | null => {
    if (!video) return null;

    const latestProgress = controller.getLatestProgress();
    return persistSnapshot({
      currentTime: Math.max(latestProgress.currentTime, Number.isFinite(video.currentTime) ? video.currentTime : 0),
      duration: Math.max(latestProgress.duration, Number.isFinite(video.duration) ? video.duration : 0),
      resumeTime: Math.max(latestProgress.resumeTime, controller.getLastPersistedResume(), Number.isFinite(video.currentTime) ? video.currentTime : 0),
    }, persistOptions);
  };

  const capture = (video: HTMLVideoElement | null, force = false): Promise<WatchProgressPersistResult> | null => {
    if (!video) return null;
    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const nextResumeTime = force
      ? Math.max(controller.getLastPersistedResume(), currentTime)
      : currentTime >= controller.getLastPersistedResume() + 1
        ? currentTime
        : controller.getLastPersistedResume();

    controller.setLatestProgress({ currentTime, duration, resumeTime: nextResumeTime });
    if (!force && Math.abs(currentTime - controller.getLastSavedTime()) < WATCH_PROGRESS_LOCAL_SAVE_INTERVAL_SECONDS) return null;
    controller.setLastSavedTime(currentTime);
    return persist(video, { forceKeep: force, forceCloud: force });
  };

  const handleEnded = (video: HTMLVideoElement | null): Promise<WatchProgressPersistResult> | null => {
    if (!video) return null;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    controller.setLatestProgress({ currentTime: duration, duration, resumeTime: duration });
    controller.setLastSavedTime(duration);
    controller.setLastPersistedResume(duration);
    const result = persist(video, { forceCloud: true, forceKeep: true });
    void result?.finally(() => clearWatchProgressWriterSession(sessionId));
    return result;
  };

  const finishSession = (video: HTMLVideoElement | null): Promise<WatchProgressPersistResult> | null => {
    const result = capture(video, true);
    if (!result) {
      clearWatchProgressWriterSession(sessionId);
      return null;
    }
    void result.finally(() => clearWatchProgressWriterSession(sessionId));
    return result;
  };

  return {
    capture,
    persist,
    persistSnapshot,
    handleEnded,
    finishSession,
  };
}
