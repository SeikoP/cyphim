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
