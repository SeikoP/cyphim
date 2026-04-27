export type RuntimeStreamKind = "hls" | "media" | "mpegts";
export type RuntimeOfflineStorageFormat = "media-file" | "hls-folder";
export type RuntimeOfflinePlaybackMode = "in-app" | "external-only";
export type RuntimeOfflineProgressStage =
  | "preparing"
  | "resolving"
  | "downloading"
  | "remuxing"
  | "finalizing"
  | "completed"
  | "failed";
export type AndroidNativePlayerSourceKind = "hls" | "media";
export type AndroidNativePlayerRequestedAction = "next" | "prev" | null;
export type AndroidNativePlayerResultStatus = "close" | "ended" | "error";
export type AndroidNativePlayerCheckpointReason = "progress" | "pause" | "close" | "ended" | "error";

export interface MediaRuntimeIdentity {
  mediaId: string;
  movieSlug: string;
  movieName: string;
  episodeName: string;
  episodeSlug?: string;
  posterUrl?: string;
}

export interface RuntimeDownloadRequest extends MediaRuntimeIdentity {
  sourceUrl: string;
  preferredKind?: "hls" | "media";
  sourceType?: "embed" | "hls" | "media";
}

export interface RuntimeDownloadResult {
  downloadId: string;
  savedPath: string;
  storageFormat: RuntimeOfflineStorageFormat;
  streamKind: RuntimeStreamKind;
  playbackMode: RuntimeOfflinePlaybackMode;
  finalMimeHint?: string;
  containerFormat?: "mp4" | "mkv";
}

export interface RuntimeDownloadProgressEvent {
  id: string;
  stage: RuntimeOfflineProgressStage;
  message: string;
  percent: number;
}

export interface RuntimeResumeRecord {
  mediaId: string;
  position: number;
  updatedAt: number;
}

export interface RuntimeOfflinePlayableItem extends MediaRuntimeIdentity {
  downloadId: string;
  filePath: string;
  streamKind: RuntimeStreamKind;
  streamUrl: string;
}

export interface AndroidNativePlayerEpisodeRouteTarget {
  episodeName: string;
  episodeSlug?: string;
  serverName: string;
  embedUrl?: string;
  m3u8Url?: string;
  mediaUrl?: string;
  mpegtsUrl?: string;
}

export interface AndroidNativePlayerLaunchPayload extends MediaRuntimeIdentity {
  sourceKind: AndroidNativePlayerSourceKind;
  sourceUrl: string;
  title: string;
  resumeAt: number;
  serverName: string;
  nextEpisode?: AndroidNativePlayerEpisodeRouteTarget | null;
  prevEpisode?: AndroidNativePlayerEpisodeRouteTarget | null;
}

export interface AndroidNativePlayerCheckpoint {
  position: number;
  duration: number;
  ended: boolean;
  isPlaying: boolean;
  reason: AndroidNativePlayerCheckpointReason;
}

export interface AndroidNativePlayerResult {
  status: AndroidNativePlayerResultStatus;
  position: number;
  duration: number;
  ended: boolean;
  requestedAction: AndroidNativePlayerRequestedAction;
  error?: string | null;
}
