import { invoke, isTauri } from "@tauri-apps/api/core";
import { updateOfflineDownload } from "../../services/offline-downloads";
import { getRuntimeStatus } from "../status/runtime-status";
import type { RuntimeDownloadRequest, RuntimeDownloadResult } from "../api/types";
import {
  createOfflineResolverJob,
  waitForOfflineResolverDownload,
  type OfflineResolverJobStatus,
} from "./server-assisted-client";

export type OfflineDownloadProviderId = "desktop-local" | "android-native" | "server-assisted";

export interface OfflineDownloadProvider {
  id: OfflineDownloadProviderId;
  startDownload: (request: RuntimeDownloadRequest) => Promise<RuntimeDownloadResult>;
}

async function startDesktopLocalDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải offline chỉ hoạt động trong ứng dụng Tauri.");
  }

  return invokeNativeOfflineDownload(request, request.sourceUrl);
}

async function startAndroidNativeDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải video trên Android chỉ hoạt động trong ứng dụng Tauri.");
  }

  return invokeNativeOfflineDownload(request, request.sourceUrl);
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

async function invokeNativeOfflineDownload(request: RuntimeDownloadRequest, sourceUrl: string): Promise<RuntimeDownloadResult> {
  return invoke<RuntimeDownloadResult>("download_video_offline", {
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
  return invokeNativeOfflineDownload(request, downloadUrl);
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

  if (provider === "android-native") {
    return {
      id: "android-native",
      startDownload: startAndroidNativeDownload,
    };
  }

  throw new Error(
    runtimeStatus?.config.device === "android"
      ? "Android hiện tải video về máy rồi mở bằng ứng dụng khác. App sẽ thử cả embed, file media trực tiếp và HLS/m3u8 qua native pipeline."
      : "Thiết bị hiện tại không có luồng tải offline khả dụng."
  );
}
