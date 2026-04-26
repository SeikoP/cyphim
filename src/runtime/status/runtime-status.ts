import { useSyncExternalStore } from "react";
import type { AppRuntimeCapabilities } from "../capabilities/app-capabilities";
import type { AppRuntimeConfig } from "../config/app-config";

export type RuntimeIssueSeverity = "warning" | "error";

export interface RuntimeIssue {
  code: string;
  severity: RuntimeIssueSeverity;
  message: string;
}

export interface AppRuntimeStatus {
  config: AppRuntimeConfig;
  capabilities: AppRuntimeCapabilities;
  issues: RuntimeIssue[];
  warningMessage: string | null;
  initializedAt: number;
}

type RuntimeStatusListener = () => void;

const listeners = new Set<RuntimeStatusListener>();

let currentStatus: AppRuntimeStatus | null = null;

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function buildIssues(config: AppRuntimeConfig, capabilities: AppRuntimeCapabilities): RuntimeIssue[] {
  const issues: RuntimeIssue[] = [];

  if (config.missingEnvKeys.length > 0) {
    issues.push({
      code: "missing-env",
      severity: "warning",
      message: `Thiếu biến môi trường: ${config.missingEnvKeys.join(", ")}. Các tính năng cloud sẽ chạy ở chế độ suy giảm.`,
    });
  }

  if (!capabilities.localStorage) {
    issues.push({
      code: "storage-unavailable",
      severity: "error",
      message: "localStorage không khả dụng. Lịch sử xem, cache và cài đặt cục bộ có thể không hoạt động.",
    });
  }

  if (!capabilities.directHls && !capabilities.nativeHls) {
    issues.push({
      code: "hls-unavailable",
      severity: "warning",
      message: "Thiết bị không có khả năng phát HLS trực tiếp. Ứng dụng sẽ phải ưu tiên nguồn embed.",
    });
  }

  if (config.device === "android" && config.offlineDownloadProvider === "unavailable") {
    issues.push({
      code: "offline-android-server-missing",
      severity: "warning",
      message: "Android chưa có backend server-assisted cho tải offline. Luồng tải ổn định hiện chỉ sẵn sàng trên desktop.",
    });
  }

  if (config.device === "android" && config.offlineDownloadProvider === "android-native") {
    issues.push({
      code: "offline-android-external-playback",
      severity: "warning",
      message: "Android tải file về máy qua native resolve pipeline, remux ra file media rồi mở bằng ứng dụng khác. App sẽ thử cả embed, file media trực tiếp và HLS/m3u8 nếu nguồn còn dùng được.",
    });
  }

  if (config.offlineDownloadProvider === "server-assisted" && !config.offlineResolverUrl) {
    issues.push({
      code: "offline-server-url-missing",
      severity: "warning",
      message: "Runtime được đặt theo hướng server-assisted nhưng chưa có VITE_OFFLINE_RESOLVER_URL.",
    });
  }

  if (!config.tmdbEnabled) {
    issues.push({
      code: "tmdb-disabled",
      severity: "warning",
      message: "Thiếu VITE_TMDB_TOKEN. Các khu vực xu hướng/ranking từ TMDB có thể không hoạt động.",
    });
  }

  if (config.uiProfile === "android-compact") {
    issues.push({
      code: "android-compact-ui",
      severity: "warning",
      message: "Android đang dùng giao diện compact và deferred runtime để ưu tiên khởi động nhanh, cuộn mượt và RAM thấp hơn.",
    });
  }

  return issues;
}

export function createRuntimeStatus(
  config: AppRuntimeConfig,
  capabilities: AppRuntimeCapabilities,
  warningMessage: string | null
): AppRuntimeStatus {
  return {
    config,
    capabilities,
    issues: buildIssues(config, capabilities),
    warningMessage,
    initializedAt: Date.now(),
  };
}

export function setRuntimeStatus(status: AppRuntimeStatus): void {
  currentStatus = status;
  emit();
}

export function getRuntimeStatus(): AppRuntimeStatus | null {
  return currentStatus;
}

export function subscribeRuntimeStatus(listener: RuntimeStatusListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useRuntimeStatus(): AppRuntimeStatus | null {
  return useSyncExternalStore(subscribeRuntimeStatus, getRuntimeStatus, getRuntimeStatus);
}
