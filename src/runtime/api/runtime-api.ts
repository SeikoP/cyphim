import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { getOfflineDownloads } from "../../services/offline-downloads";
import type {
  AndroidNativePlayerCheckpoint,
  AndroidNativePlayerLaunchPayload,
  AndroidNativePlayerResult,
  RuntimeDownloadRequest,
  RuntimeDownloadResult,
  RuntimeOfflinePlayableItem,
} from "./types";
import { deleteRuntimeOfflineItem, openRuntimeOfflineItem, openRuntimeOfflineItemExternally, startRuntimeOfflineDownload } from "../offline/download-manager";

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

  async launchAndroidNativePlayer(
    payload: AndroidNativePlayerLaunchPayload,
    options?: { onCheckpoint?: (checkpoint: AndroidNativePlayerCheckpoint) => void }
  ): Promise<AndroidNativePlayerResult> {
    if (!isTauri()) {
      throw new Error("Android native player chỉ hoạt động trong ứng dụng Tauri.");
    }

    const progressChannel = new Channel<AndroidNativePlayerCheckpoint>();
    if (options?.onCheckpoint) {
      progressChannel.onmessage = options.onCheckpoint;
    }

    return invoke<AndroidNativePlayerResult>("launch_android_native_player", {
      payload,
      progressChannel,
    });
  }
}

export const mediaRuntime = new MediaRuntimeApi();
