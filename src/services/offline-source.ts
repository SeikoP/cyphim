import type { EpisodeItem } from "../types/movie";
import type { OfflineDownloadKind } from "./offline-downloads";

export type OfflineSourceType = "embed" | "hls" | "media";
export type OfflineDownloadAvailabilityStatus =
  | "downloadable-hls"
  | "missing-hls-source";

export interface OfflineDownloadAvailability {
  status: OfflineDownloadAvailabilityStatus;
  reason: string;
  downloadable: boolean;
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

export function chooseOfflineDownloadSource(
  episode: Pick<EpisodeItem, "link_embed" | "link_m3u8">
): OfflineDownloadAvailability {
  const embedUrl = normalizeUrl(episode.link_embed);
  const hlsUrl = normalizeUrl(episode.link_m3u8);
  if (hlsUrl && !looksLikeDirectMediaUrl(hlsUrl)) {
    return {
      status: "downloadable-hls",
      reason: "Nguồn HLS/m3u8 có thể tải để xem offline trong ứng dụng.",
      downloadable: true,
      sourceUrl: hlsUrl,
      kind: "hls",
      sourceType: "hls",
    };
  }

  return {
    status: "missing-hls-source",
    reason: embedUrl
      ? "Tập này chỉ có nguồn embed nên không hỗ trợ tải offline."
      : "Tập này không có nguồn HLS/m3u8 để tải offline.",
    downloadable: false,
    sourceUrl: "",
    kind: "hls",
    sourceType: "hls",
  };
}

export function inferOfflineSourceType(sourceUrl: string, kind: OfflineDownloadKind): OfflineSourceType | null {
  const normalized = normalizeUrl(sourceUrl).toLowerCase();

  if (normalized.includes(".m3u8") || kind === "hls") {
    return "hls";
  }

  return null;
}
