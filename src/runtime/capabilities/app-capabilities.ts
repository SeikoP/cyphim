import type { AppRuntimeConfig } from "../config/app-config";

export interface AppRuntimeCapabilities {
  tauri: boolean;
  notifications: boolean;
  offlineDownload: boolean;
  offlineLocalPipeline: boolean;
  offlineAndroidNative: boolean;
  offlineServerPipeline: boolean;
  supportsAndroidNativePlayback: boolean;
  directHls: boolean;
  nativeHls: boolean;
  localStorage: boolean;
  compactUi: boolean;
  deferredServices: boolean;
  reducedMotion: boolean;
}

function canUseLocalStorage(): boolean {
  try {
    const key = "__cyphim_runtime_probe__";
    localStorage.setItem(key, "1");
    localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function canUseNativeHls(): boolean {
  try {
    const video = document.createElement("video");
    return Boolean(video.canPlayType("application/vnd.apple.mpegurl"));
  } catch {
    return false;
  }
}

export function detectAppRuntimeCapabilities(config: AppRuntimeConfig): AppRuntimeCapabilities {
  const offlineLocalPipeline = config.offlineDownloadProvider === "desktop-local";
  const offlineAndroidNative = config.offlineDownloadProvider === "android-native";
  const offlineServerPipeline = config.offlineDownloadProvider === "server-assisted";

  return {
    tauri: config.mode === "tauri",
    notifications: typeof Notification !== "undefined" || config.mode === "tauri",
    offlineDownload: offlineLocalPipeline || offlineAndroidNative || offlineServerPipeline,
    offlineLocalPipeline,
    offlineAndroidNative,
    offlineServerPipeline,
    supportsAndroidNativePlayback: config.androidNativePlaybackEnabled,
    directHls: typeof MediaSource !== "undefined",
    nativeHls: canUseNativeHls(),
    localStorage: canUseLocalStorage(),
    compactUi: config.uiProfile === "android-compact",
    deferredServices: config.deferredServices,
    reducedMotion: config.reducedMotionAndroid,
  };
}
