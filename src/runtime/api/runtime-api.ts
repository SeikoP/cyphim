import { invoke, isTauri } from "@tauri-apps/api/core";
import { getOfflineDownloads } from "../../services/offline-downloads";
import type {
  RuntimeDownloadRequest,
  RuntimeDownloadResult,
  RuntimeOfflinePlayableItem,
} from "./types";
import { deleteRuntimeOfflineItem, openRuntimeOfflineItem, openRuntimeOfflineItemExternally, startRuntimeOfflineDownload } from "../offline/download-manager";

const IMMERSIVE_MODE_PLUGIN_TARGETS = [
  "plugin:immersiveMode|setEnabled",
  "plugin:immersive-mode|setEnabled",
  "plugin:immersiveMode|set_enabled",
  "plugin:immersive-mode|set_enabled",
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

  async setPlayerImmersiveMode(enabled: boolean): Promise<void> {
    await setAndroidPlayerImmersiveMode(enabled);
  }
}

export const mediaRuntime = new MediaRuntimeApi();
