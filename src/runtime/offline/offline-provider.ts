import { invoke, isTauri } from "@tauri-apps/api/core";
import { getRuntimeStatus } from "../status/runtime-status";
import type { RuntimeDownloadRequest, RuntimeDownloadResult } from "../api/types";

export type OfflineDownloadProviderId = "desktop-local" | "android-native";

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

async function invokeNativeOfflineDownload(request: RuntimeDownloadRequest, sourceUrl: string): Promise<RuntimeDownloadResult> {
  return invoke<RuntimeDownloadResult>("download_video_offline", {
    url: sourceUrl,
    fileName: `${request.movieSlug}_${request.episodeSlug || request.episodeName}`,
    downloadId: request.mediaId,
  });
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

  if (provider === "android-native") {
    return {
      id: "android-native",
      startDownload: startAndroidNativeDownload,
    };
  }

  throw new Error(
    runtimeStatus?.config.device === "android"
      ? "Android offline hiện chỉ ổn định với nguồn m3u8 hoặc file media trực tiếp để tải và mở bằng ứng dụng khác."
      : "Thiết bị hiện tại không có luồng tải offline khả dụng."
  );
}
