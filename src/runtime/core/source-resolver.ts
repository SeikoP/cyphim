import type { MediaRuntimePlaybackRequest, RuntimePlaybackSession } from "../api/types";

function makeSessionId(mediaId: string): string {
  return `${mediaId}:${Date.now()}`;
}

export function resolvePlaybackSource(request: MediaRuntimePlaybackRequest, resumeAt: number): RuntimePlaybackSession {
  const { embedUrl = "", hlsUrl = "", mediaUrl = "" } = request.sources;

  if (mediaUrl) {
    return {
      sessionId: makeSessionId(request.mediaId),
      streamKind: "media",
      streamUrl: mediaUrl,
      sourceUrl: mediaUrl,
      resumeAt,
      isOffline: mediaUrl.startsWith("http://asset.localhost"),
    };
  }

  if (hlsUrl) {
    return {
      sessionId: makeSessionId(request.mediaId),
      streamKind: "hls",
      streamUrl: hlsUrl,
      sourceUrl: hlsUrl,
      resumeAt,
      isOffline: hlsUrl.startsWith("http://asset.localhost"),
    };
  }

  if (embedUrl) {
    return {
      sessionId: makeSessionId(request.mediaId),
      streamKind: "embed",
      streamUrl: embedUrl,
      sourceUrl: embedUrl,
      resumeAt,
      isOffline: false,
    };
  }

  throw new Error("Runtime không nhận được nguồn phát hợp lệ.");
}
