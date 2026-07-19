import { getMissingEnvKeys, getOptionalEnv, REQUIRED_APP_ENV_KEYS } from "../../lib/env";
import { DEFAULT_TMDB_PROXY_URL } from "./tmdb-proxy";

export type AppRuntimeMode = "tauri" | "web";
export type AppRuntimeDevice = "desktop" | "android" | "ios" | "web";
export type OfflineDownloadProviderMode = "desktop-local" | "android-native" | "unavailable";
export type AppRuntimeUiProfile = "default" | "android-compact";

export interface AppRuntimeConfig {
  mode: AppRuntimeMode;
  device: AppRuntimeDevice;
  uiProfile: AppRuntimeUiProfile;
  requiredEnvKeys: readonly string[];
  missingEnvKeys: string[];
  cloudEnabled: boolean;
  tmdbEnabled: boolean;
  ophimBaseUrl: string;
  offlineDownloadProvider: OfflineDownloadProviderMode;
  deferredServices: boolean;
  reducedMotionAndroid: boolean;
  androidExternalDownloadSupported: boolean;
  androidRequiresExternalPlayback: boolean;
  androidDirectDownloadOnly: boolean;
}

function detectRuntimeMode(): AppRuntimeMode {
  return "__TAURI_INTERNALS__" in window ? "tauri" : "web";
}

function detectRuntimeDevice(mode: AppRuntimeMode): AppRuntimeDevice {
  const userAgent = navigator.userAgent || "";
  if (mode !== "tauri") return "web";
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  return "desktop";
}

export function getAppRuntimeConfig(): AppRuntimeConfig {
  const missingEnvKeys = getMissingEnvKeys();
  const mode = detectRuntimeMode();
  const device = detectRuntimeDevice(mode);
  const uiProfile: AppRuntimeUiProfile = device === "android" ? "android-compact" : "default";
  const offlineDownloadProvider: OfflineDownloadProviderMode =
    device === "desktop"
      ? "desktop-local"
      : device === "android"
        ? "android-native"
        : "unavailable";

  return {
    mode,
    device,
    uiProfile,
    requiredEnvKeys: REQUIRED_APP_ENV_KEYS,
    missingEnvKeys,
    cloudEnabled: missingEnvKeys.length === 0,
    tmdbEnabled: Boolean(getOptionalEnv("VITE_TMDB_TOKEN") || getOptionalEnv("VITE_TMDB_PROXY_URL") || DEFAULT_TMDB_PROXY_URL),
    ophimBaseUrl: (getOptionalEnv("VITE_OPHIM_BASE_URL") || "https://ophim1.com").replace(/\/+$/, ""),
    offlineDownloadProvider,
    deferredServices: device === "android",
    reducedMotionAndroid: device === "android",
    androidExternalDownloadSupported: device === "android",
    androidRequiresExternalPlayback: device === "android",
    androidDirectDownloadOnly: false,
  };
}
