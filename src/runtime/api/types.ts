export type RuntimeStreamKind = "hls" | "media" | "mpegts";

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

export interface RuntimeOfflinePlayableItem extends MediaRuntimeIdentity {
  downloadId: string;
  filePath: string;
  streamKind: RuntimeStreamKind;
  streamUrl: string;
}
