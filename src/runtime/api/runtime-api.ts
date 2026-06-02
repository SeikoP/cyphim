import { invoke, isTauri } from "@tauri-apps/api/core";
import { getOfflineDownloads } from "../../services/offline-downloads";
import type {
  RuntimeDownloadRequest,
  RuntimeDownloadResult,
  RuntimeOfflinePlayableItem,
} from "./types";
import { deleteRuntimeOfflineItem, openRuntimeOfflineItem, openRuntimeOfflineItemExternally, startRuntimeOfflineDownload } from "../offline/download-manager";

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

export interface RuntimeSystemVolume {
  current: number;
  max: number;
  percent: number;
}

export interface RuntimeSystemBrightness {
  current: number;
  max: number;
  percent: number;
  canWrite: boolean;
}

async function invokeFirstAndroidPluginTarget<T>(commands: string[], args?: Record<string, unknown>): Promise<T | undefined> {
  if (typeof window === "undefined" || !isTauri()) {
    return undefined;
  }

  let lastError: unknown = null;
  for (const command of commands) {
    try {
      return args === undefined ? await invoke<T>(command) : await invoke<T>(command, args);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Không thể gọi Android runtime plugin.");
}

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

  async setPlayerImmersiveMode(enabled: boolean): Promise<void> {
    await setAndroidPlayerImmersiveMode(enabled);
  }

  async setPlayerOrientation(mode: "portrait" | "landscape" | "auto"): Promise<void> {
    await setAndroidPlayerOrientation(mode);
  }

  async getSystemMediaVolume(): Promise<RuntimeSystemVolume | undefined> {
    return invokeFirstAndroidPluginTarget<RuntimeSystemVolume>([
      "plugin:immersive-mode|getSystemMediaVolume",
      "plugin:immersiveMode|getSystemMediaVolume",
      "plugin:immersive-mode|get_system_media_volume",
      "plugin:immersiveMode|get_system_media_volume",
      "get_system_media_volume",
    ]);
  }

  async setSystemMediaVolume(percent: number): Promise<RuntimeSystemVolume | undefined> {
    return invokeFirstAndroidPluginTarget<RuntimeSystemVolume>([
      "plugin:immersive-mode|setSystemMediaVolume",
      "plugin:immersiveMode|setSystemMediaVolume",
      "plugin:immersive-mode|set_system_media_volume",
      "plugin:immersiveMode|set_system_media_volume",
      "set_system_media_volume",
    ], { percent });
  }

  async getSystemBrightness(): Promise<RuntimeSystemBrightness | undefined> {
    return invokeFirstAndroidPluginTarget<RuntimeSystemBrightness>([
      "plugin:immersive-mode|getSystemBrightness",
      "plugin:immersiveMode|getSystemBrightness",
      "plugin:immersive-mode|get_system_brightness",
      "plugin:immersiveMode|get_system_brightness",
      "get_system_brightness",
    ]);
  }

  async setSystemBrightness(percent: number): Promise<RuntimeSystemBrightness | undefined> {
    return invokeFirstAndroidPluginTarget<RuntimeSystemBrightness>([
      "plugin:immersive-mode|setSystemBrightness",
      "plugin:immersiveMode|setSystemBrightness",
      "plugin:immersive-mode|set_system_brightness",
      "plugin:immersiveMode|set_system_brightness",
      "set_system_brightness",
    ], { percent });
  }

  async canWriteSystemSettings(): Promise<boolean | undefined> {
    const result = await invokeFirstAndroidPluginTarget<boolean | { value?: boolean }>([
      "plugin:immersive-mode|canWriteSystemSettings",
      "plugin:immersiveMode|canWriteSystemSettings",
      "plugin:immersive-mode|can_write_system_settings",
      "plugin:immersiveMode|can_write_system_settings",
      "can_write_system_settings",
    ]);
    return typeof result === "object" ? Boolean(result?.value) : result;
  }

  async openWriteSettingsPanel(): Promise<void> {
    await invokeFirstAndroidPluginTarget<void>([
      "plugin:immersive-mode|openWriteSettingsPanel",
      "plugin:immersiveMode|openWriteSettingsPanel",
      "plugin:immersive-mode|open_write_settings_panel",
      "plugin:immersiveMode|open_write_settings_panel",
      "open_write_settings_panel",
    ]);
  }
}

export const mediaRuntime = new MediaRuntimeApi();
