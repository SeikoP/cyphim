import type { EpisodeItem } from "../types/movie";
import type { OfflineDownloadKind } from "./offline-downloads";

export type OfflineSourceType = "embed" | "hls" | "media";

export interface OfflineDownloadSource {
  sourceUrl: string;
  kind: OfflineDownloadKind;
  sourceType: OfflineSourceType;
}

function normalizeUrl(value?: string): string {
  return (value || "").trim();
}

function looksLikeDirectMediaUrl(value: string): boolean {
  const normalized = value.toLowerCase();
  return /\.(mp4|webm|mkv|mov)(\?|$)/.test(normalized);
}

export function chooseOfflineDownloadSource(episode: Pick<EpisodeItem, "link_embed" | "link_m3u8">): OfflineDownloadSource | null {
  const embedUrl = normalizeUrl(episode.link_embed);
  const mediaUrl = normalizeUrl(episode.link_m3u8);

  if (embedUrl) {
    return {
      sourceUrl: embedUrl,
      kind: "media",
      sourceType: "embed",
    };
  }

  if (mediaUrl && looksLikeDirectMediaUrl(mediaUrl)) {
    return {
      sourceUrl: mediaUrl,
      kind: "media",
      sourceType: "media",
    };
  }

  return null;
}

export function inferOfflineSourceType(sourceUrl: string, kind: OfflineDownloadKind): OfflineSourceType {
  const normalized = normalizeUrl(sourceUrl).toLowerCase();

  if (normalized.includes(".m3u8") || kind === "hls") {
    return "hls";
  }

  if (/\.(mp4|webm|mkv|mov)(\?|$)/.test(normalized)) {
    return "media";
  }

  return "embed";
}
