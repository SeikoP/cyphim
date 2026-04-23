import { cloudUpsertWatchHistory } from "../../services/cloud";
import { getContinueWatching, upsertContinueWatching } from "../../services/library";
import type { RuntimeProgressPayload, RuntimeResumeRecord } from "../api/types";

function getStorageKey(movieSlug: string, episodeName: string): string {
  return `progress_${movieSlug}_${episodeName}`;
}

export function readRuntimeResume(mediaId: string, movieSlug: string, episodeName: string, resumeAt = 0): RuntimeResumeRecord {
  const continueWatching = getContinueWatching().find(
    (item) => item.movieSlug === movieSlug && item.episodeName === episodeName
  );
  const localSeconds = Number(localStorage.getItem(getStorageKey(movieSlug, episodeName)) || "0");
  const position = Math.max(continueWatching?.currentTime || 0, localSeconds, resumeAt, 0);

  return {
    mediaId,
    position,
    updatedAt: continueWatching?.updatedAt || Date.now(),
  };
}

export async function persistRuntimeProgress(payload: RuntimeProgressPayload): Promise<void> {
  const currentTime = Math.max(0, Math.floor(payload.currentTime));
  localStorage.setItem(getStorageKey(payload.movieSlug, payload.episodeName), String(currentTime));

  const watchItem = {
    movieSlug: payload.movieSlug,
    movieName: payload.movieName,
    posterUrl: payload.posterUrl || "",
    episodeName: payload.episodeName,
    episodeSlug: payload.episodeSlug,
    embedUrl: payload.embedUrl || payload.mediaUrl,
    m3u8Url: payload.hlsUrl || "",
    currentTime,
    duration: Math.max(0, Math.floor(payload.duration)),
    progressSource: payload.progressSource,
    subtitleLangUsed: payload.subtitleLangUsed,
    qualityWatched: payload.qualityWatched,
    deviceName: payload.deviceName,
    updatedAt: Date.now(),
  };

  upsertContinueWatching(watchItem, { forceKeep: true });

  if (payload.syncCloud) {
    await cloudUpsertWatchHistory(watchItem);
  }
}
