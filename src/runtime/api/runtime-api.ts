import { invoke, isTauri } from "@tauri-apps/api/core";
import { getOfflineDownloads } from "../../services/offline-downloads";
import type {
  RuntimeNativePlayerCheckpoint,
  RuntimeNativePlayerLaunchRequest,
  RuntimeNativePlayerResult,
  RuntimeDownloadRequest,
  RuntimeDownloadResult,
  RuntimeOfflinePlayableItem,
} from "./types";
import { deleteRuntimeOfflineItem, launchRuntimeNativePlayer, openRuntimeOfflineItem, openRuntimeOfflineItemExternally, openRuntimeOfflineItemInNativePlayer, startRuntimeOfflineDownload } from "../offline/download-manager";

const IMMERSIVE_MODE_PLUGIN_TARGETS = [
  "plugin:immersive-mode|set_enabled",
  "plugin:immersiveMode|set_enabled",
  "plugin:immersive-mode|setEnabled",
  "plugin:immersiveMode|setEnabled",
];

const PLAYER_ORIENTATION_PLUGIN_TARGETS = [
  "plugin:immersive-mode|set_orientation",
  "plugin:immersiveMode|set_orientation",
  "plugin:immersive-mode|setOrientation",
  "plugin:immersiveMode|setOrientation",
];

async function setAndroidPlayerImmersiveMode(enabled: boolean): Promise<void> {
  if (typeof window === "undefined" || !isTauri()) {
    return;
  }

  let lastError: unknown = null;
  for (const command of IMMERSIVE_MODE_PLUGIN_TARGETS) {
    try {
      await invoke(command, { enabled });
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Không thể đồng bộ immersive mode với Android shell.");
}

async function setAndroidPlayerOrientation(mode: "portrait" | "landscape" | "auto"): Promise<void> {
  if (typeof window === "undefined" || !isTauri()) {
    return;
  }

  let lastError: unknown = null;
  for (const command of PLAYER_ORIENTATION_PLUGIN_TARGETS) {
    try {
      await invoke(command, { mode });
      return;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Không thể đồng bộ orientation với Android shell.");
}

class MediaRuntimeApi {
  async startOfflineDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
    return startRuntimeOfflineDownload(request);
  }

  async openOfflineItemById(downloadId: string): Promise<RuntimeOfflinePlayableItem> {
    const item = getOfflineDownloads().find((entry) => entry.id === downloadId);
    if (!item) {
      throw new Error("Không tìm thấy bản tải offline.");
    }
    return openRuntimeOfflineItem(item);
  }

  async deleteOfflineItemById(downloadId: string): Promise<void> {
    const item = getOfflineDownloads().find((entry) => entry.id === downloadId);
    if (!item) {
      return;
    }
    await deleteRuntimeOfflineItem(item);
  }

  async openOfflineItemExternallyById(downloadId: string): Promise<void> {
    const item = getOfflineDownloads().find((entry) => entry.id === downloadId);
    if (!item) {
      throw new Error("Không tìm thấy bản tải offline.");
    }
    await openRuntimeOfflineItemExternally(item);
  }

  async openOfflineItemInNativePlayerById(downloadId: string): Promise<void> {
    const item = getOfflineDownloads().find((entry) => entry.id === downloadId);
    if (!item) {
      throw new Error("Không tìm thấy bản tải offline.");
    }
    await openRuntimeOfflineItemInNativePlayer(item);
  }

  async launchNativePlayer(
    request: RuntimeNativePlayerLaunchRequest,
    options?: { onProgress?: (checkpoint: RuntimeNativePlayerCheckpoint) => void; replaceExisting?: boolean }
  ): Promise<RuntimeNativePlayerResult> {
    return launchRuntimeNativePlayer(request, options);
  }

  async setPlayerImmersiveMode(enabled: boolean): Promise<void> {
    await setAndroidPlayerImmersiveMode(enabled);
  }

  async setPlayerOrientation(mode: "portrait" | "landscape" | "auto"): Promise<void> {
    await setAndroidPlayerOrientation(mode);
  }
}

export const mediaRuntime = new MediaRuntimeApi();
