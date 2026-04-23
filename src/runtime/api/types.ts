export type RuntimeStreamKind = "embed" | "hls" | "media";

export interface MediaRuntimeSources {
  embedUrl?: string;
  hlsUrl?: string;
  mediaUrl?: string;
}

export interface MediaRuntimeIdentity {
  mediaId: string;
  movieSlug: string;
  movieName: string;
  episodeName: string;
  episodeSlug?: string;
  posterUrl?: string;
}

export interface MediaRuntimePlaybackRequest extends MediaRuntimeIdentity {
  sources: MediaRuntimeSources;
  resumeAt?: number;
}

export interface RuntimePlaybackSession {
  sessionId: string;
  streamKind: RuntimeStreamKind;
  streamUrl: string;
  sourceUrl: string;
  resumeAt: number;
  isOffline: boolean;
}

export interface RuntimeDownloadRequest extends MediaRuntimeIdentity {
  sourceUrl: string;
  preferredKind?: "hls" | "media";
}

export interface RuntimeDownloadResult {
  downloadId: string;
  savedPath: string;
}

export interface RuntimeResumeRecord {
  mediaId: string;
  position: number;
  updatedAt: number;
}

export interface RuntimeProgressPayload extends MediaRuntimeIdentity {
  embedUrl?: string;
  hlsUrl?: string;
  mediaUrl?: string;
  currentTime: number;
  duration: number;
  progressSource: "direct" | "estimated";
  subtitleLangUsed?: string;
  qualityWatched?: string;
  deviceName?: string;
  syncCloud?: boolean;
}

export interface RuntimeOfflinePlayableItem extends MediaRuntimeIdentity {
  downloadId: string;
  filePath: string;
  streamKind: Exclude<RuntimeStreamKind, "embed">;
  streamUrl: string;
}

export interface RuntimePlayerContext {
  subtitleLangUsed?: string;
  defaultQualityLabel?: string;
  deviceName?: string;
}

export interface RuntimeQualityOption {
  height: number;
  bitrate?: number;
}

export interface RuntimePlayerSnapshot {
  session: RuntimePlaybackSession | null;
  embedUrl: string;
  error: string | null;
  offlineMessage: string | null;
  isDownloadingOffline: boolean;
  cloudSyncedAt: number | null;
  qualityOptions: RuntimeQualityOption[];
  selectedQualityLevel: number;
}
