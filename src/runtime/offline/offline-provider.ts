import { invoke, isTauri } from "@tauri-apps/api/core";
import { getRuntimeStatus } from "../status/runtime-status";
import type { RuntimeDownloadRequest, RuntimeDownloadResult } from "../api/types";

export type OfflineDownloadProviderId = "hls-local";

export interface OfflineDownloadProvider {
  id: OfflineDownloadProviderId;
  startDownload: (request: RuntimeDownloadRequest) => Promise<RuntimeDownloadResult>;
}

async function startHlsLocalDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải offline chỉ hoạt động trong ứng dụng Tauri.");
  }
  if (request.sourceType !== "hls" && request.preferredKind !== "hls") {
    throw new Error("Chỉ hỗ trợ tải nguồn HLS/m3u8.");
  }

  return invoke<RuntimeDownloadResult>("download_hls_offline", {
    url: request.sourceUrl,
    fileName: `${request.movieSlug}_${request.episodeSlug || request.episodeName}`,
    downloadId: request.mediaId,
  });
}

export function resolveOfflineDownloadProvider(): OfflineDownloadProvider {
  const runtimeStatus = getRuntimeStatus();
  if (!runtimeStatus || runtimeStatus.config.offlineDownloadProvider === "unavailable") {
    throw new Error("Thiết bị hiện tại không có luồng tải HLS offline khả dụng.");
  }
  return { id: "hls-local", startDownload: startHlsLocalDownload };
}
