import { invoke, isTauri } from "@tauri-apps/api/core";
import { updateOfflineDownload } from "../../services/offline-downloads";
import { getRuntimeStatus } from "../status/runtime-status";
import type { RuntimeDownloadRequest, RuntimeDownloadResult } from "../api/types";
import {
  createOfflineResolverJob,
  waitForOfflineResolverDownload,
  type OfflineResolverJobStatus,
} from "./server-assisted-client";

export type OfflineDownloadProviderId = "desktop-local" | "android-direct" | "server-assisted";

export interface OfflineDownloadProvider {
  id: OfflineDownloadProviderId;
  startDownload: (request: RuntimeDownloadRequest) => Promise<RuntimeDownloadResult>;
}

function isDirectMediaUrl(url: string): boolean {
  return /\.(mp4|webm|mkv|mov)(\?|$)/i.test(url.trim());
}

async function startDesktopLocalDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải offline chỉ hoạt động trong ứng dụng Tauri.");
  }

  const savedPath = await invokeNativeOfflineDownload(request, request.sourceUrl);

  return {
    downloadId: request.mediaId,
    savedPath,
  };
}

async function startAndroidDirectDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải video trên Android chỉ hoạt động trong ứng dụng Tauri.");
  }

  if (!isDirectMediaUrl(request.sourceUrl)) {
    throw new Error("Android hiện chỉ tải trực tiếp được file media thật. Nguồn này vẫn là embed hoặc HLS/m3u8.");
  }

  const savedPath = await invokeNativeOfflineDownload(request, request.sourceUrl);

  return {
    downloadId: request.mediaId,
    savedPath,
  };
}

function updateServerAssistedProgress(mediaId: string, status: OfflineResolverJobStatus): void {
  const labels: Record<OfflineResolverJobStatus, string> = {
    pending: "Đang gửi job đến offline resolver...",
    processing: "Server đang resolve/remux nguồn offline...",
    completed: "Server đã sẵn sàng file tải xuống. Đang tải về máy...",
    failed: "Server-assisted offline thất bại.",
  };

  const percents: Record<OfflineResolverJobStatus, number> = {
    pending: 8,
    processing: 35,
    completed: 72,
    failed: 0,
  };

  updateOfflineDownload(mediaId, {
    progressLabel: labels[status],
    progressPercent: percents[status],
  });
}

async function invokeNativeOfflineDownload(request: RuntimeDownloadRequest, sourceUrl: string): Promise<string> {
  return invoke<string>("download_video_offline", {
    url: sourceUrl,
    fileName: `${request.movieSlug}_${request.episodeName}`,
    downloadId: request.mediaId,
  });
}

async function startServerAssistedDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  const resolverUrl = getRuntimeStatus()?.config.offlineResolverUrl;
  if (!resolverUrl) {
    throw new Error("Server-assisted offline chưa được cấu hình. Thiếu VITE_OFFLINE_RESOLVER_URL.");
  }

  const job = await createOfflineResolverJob(resolverUrl, request);
  const downloadUrl = await waitForOfflineResolverDownload(resolverUrl, job, (status) => {
    updateServerAssistedProgress(request.mediaId, status);
  });
  const savedPath = await invokeNativeOfflineDownload(request, downloadUrl);

  return {
    downloadId: request.mediaId,
    savedPath,
  };
}

export function resolveOfflineDownloadProvider(): OfflineDownloadProvider {
  const runtimeStatus = getRuntimeStatus();
  const provider = runtimeStatus?.config.offlineDownloadProvider || "unavailable";

  if (provider === "desktop-local") {
    return {
      id: "desktop-local",
      startDownload: startDesktopLocalDownload,
    };
  }

  if (provider === "server-assisted") {
    return {
      id: "server-assisted",
      startDownload: startServerAssistedDownload,
    };
  }

  if (provider === "android-direct") {
    return {
      id: "android-direct",
      startDownload: startAndroidDirectDownload,
    };
  }

  throw new Error(
    runtimeStatus?.config.device === "android"
      ? "Android hiện chỉ hỗ trợ tải file media trực tiếp về máy. Nguồn HLS/m3u8 sẽ không được tải."
      : "Thiết bị hiện tại không có luồng tải offline khả dụng."
  );
}
