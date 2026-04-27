import { cloudUpsertWatchHistory } from "../../services/cloud";
import { upsertContinueWatching, type ContinueWatchingItem } from "../../services/library";
import type { PlaybackProgressSnapshot, ResumeController } from "./resume-controller";

interface CreatePlaybackProgressWriterOptions {
  controller: ResumeController;
  createPayload: (currentTime: number, duration: number, resumeTime: number) => ContinueWatchingItem | null;
}

export function createPlaybackProgressWriter(options: CreatePlaybackProgressWriterOptions) {
  const { controller, createPayload } = options;

  const persistSnapshot = (snapshot: PlaybackProgressSnapshot, persistOptions?: { forceKeep?: boolean; forceCloud?: boolean }) => {
    const currentTime = Math.max(0, snapshot.currentTime);
    const duration = Math.max(0, snapshot.duration);
    const resumeTime = Math.max(snapshot.resumeTime, controller.getLastPersistedResume(), currentTime);
    const payload = createPayload(currentTime, duration, resumeTime);
    if (!payload) return;

    controller.setLatestProgress({ currentTime, duration, resumeTime });
    controller.setLastPersistedResume(resumeTime);
    upsertContinueWatching(payload, { forceKeep: persistOptions?.forceKeep });

    const shouldPushCloud =
      persistOptions?.forceCloud ||
      Math.abs(resumeTime - controller.getLastCloudSyncTime()) >= 1.2;

    if (shouldPushCloud) {
      controller.setLastCloudSyncTime(resumeTime);
      void cloudUpsertWatchHistory(payload).catch(() => {});
    }
  };

  const persist = (video: HTMLVideoElement | null, persistOptions?: { forceKeep?: boolean; forceCloud?: boolean }) => {
    if (!video) return;

    const latestProgress = controller.getLatestProgress();
    persistSnapshot({
      currentTime: Math.max(latestProgress.currentTime, Number.isFinite(video.currentTime) ? video.currentTime : 0),
      duration: Math.max(latestProgress.duration, Number.isFinite(video.duration) ? video.duration : 0),
      resumeTime: Math.max(latestProgress.resumeTime, controller.getLastPersistedResume(), Number.isFinite(video.currentTime) ? video.currentTime : 0),
    }, persistOptions);
  };

  const capture = (video: HTMLVideoElement | null, force = false) => {
    if (!video) return;
    const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const nextResumeTime = force
      ? Math.max(controller.getLastPersistedResume(), currentTime)
      : currentTime >= controller.getLastPersistedResume() + 1
        ? currentTime
        : controller.getLastPersistedResume();

    controller.setLatestProgress({ currentTime, duration, resumeTime: nextResumeTime });
    if (!force && Math.abs(currentTime - controller.getLastSavedTime()) < 1) return;
    controller.setLastSavedTime(currentTime);
    persist(video, { forceKeep: force, forceCloud: force });
  };

  const handleEnded = (video: HTMLVideoElement | null) => {
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    controller.setLatestProgress({ currentTime: duration, duration, resumeTime: duration });
    controller.setLastSavedTime(duration);
    controller.setLastPersistedResume(duration);
    persist(video, { forceCloud: true });
  };

  return {
    capture,
    persist,
    persistSnapshot,
    handleEnded,
  };
}
