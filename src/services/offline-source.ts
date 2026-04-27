import type { EpisodeItem } from "../types/movie";
import type { OfflineDownloadKind } from "./offline-downloads";

export type OfflineSourceType = "embed" | "hls" | "media";
export type OfflineDownloadAvailabilityStatus =
  | "downloadable-via-embed"
  | "downloadable-direct-media"
  | "downloadable-hls"
  | "unsupported-android-embed"
  | "missing-source";

export interface OfflineDownloadAvailability {
  status: OfflineDownloadAvailabilityStatus;
  reason: string;
  downloadable: boolean;
  sourceUrl: string;
  kind: OfflineDownloadKind;
  sourceType: OfflineSourceType;
}

export interface OfflineDownloadSourceOptions {
  androidNativeExternalPlayback?: boolean;
}

function normalizeUrl(value?: string): string {
  return (value || "").trim();
}

function looksLikeDirectMediaUrl(value: string): boolean {
  const normalized = value.toLowerCase();
  return /\.(mp4|webm|mkv|mov)(\?|$)/.test(normalized);
}

export function chooseOfflineDownloadSource(
  episode: Pick<EpisodeItem, "link_embed" | "link_m3u8">,
  options: OfflineDownloadSourceOptions = {}
): OfflineDownloadAvailability {
  const embedUrl = normalizeUrl(episode.link_embed);
  const mediaUrl = normalizeUrl(episode.link_m3u8);

  if (options.androidNativeExternalPlayback) {
    if (mediaUrl && looksLikeDirectMediaUrl(mediaUrl)) {
      return {
        status: "downloadable-direct-media",
        reason: "Nguồn đã là file media trực tiếp.",
        downloadable: true,
        sourceUrl: mediaUrl,
        kind: "media",
        sourceType: "media",
      };
    }

    if (mediaUrl) {
      return {
        status: "downloadable-hls",
        reason: "Sẽ tải dữ liệu HLS rồi remux thành file media để mở bằng ứng dụng khác.",
        downloadable: true,
        sourceUrl: mediaUrl,
        kind: "hls",
        sourceType: "hls",
      };
    }

    if (embedUrl) {
      return {
        status: "unsupported-android-embed",
        reason: "Android offline hiện chưa hỗ trợ ổn định nguồn chỉ có embed. Cần m3u8 để tải và remux ra file media.",
        downloadable: false,
        sourceUrl: embedUrl,
        kind: "media",
        sourceType: "embed",
      };
    }

    return {
      status: "missing-source",
      reason: "Không có nguồn tải phù hợp.",
      downloadable: false,
      sourceUrl: "",
      kind: "media",
      sourceType: "media",
    };
  }

  if (embedUrl) {
    return {
      status: "downloadable-via-embed",
      reason: "Có thể tải qua nguồn embed.",
      downloadable: true,
      sourceUrl: embedUrl,
      kind: "media",
      sourceType: "embed",
    };
  }

  if (mediaUrl && looksLikeDirectMediaUrl(mediaUrl)) {
    return {
      status: "downloadable-direct-media",
      reason: "Nguồn đã là file media trực tiếp.",
      downloadable: true,
      sourceUrl: mediaUrl,
      kind: "media",
      sourceType: "media",
    };
  }

  if (mediaUrl) {
    return {
      status: "downloadable-hls",
      reason: "Chỉ có nguồn HLS/m3u8.",
      downloadable: true,
      sourceUrl: mediaUrl,
      kind: "hls",
      sourceType: "hls",
    };
  }

  return {
    status: "missing-source",
    reason: "Không có nguồn tải phù hợp.",
    downloadable: false,
    sourceUrl: "",
    kind: "media",
    sourceType: "media",
  };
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
