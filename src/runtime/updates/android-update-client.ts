import { invoke } from "@tauri-apps/api/core";
import type {
  AndroidDownloadStatus,
  AndroidInstallCapability,
  AndroidNativeManifest,
  PermissionSettingsTarget,
} from "./android-update-types";

const COMMAND_PREFIX = "plugin:android-updater|";

function normalizeNativeError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }
  if (typeof error === "string") {
    return new Error(error);
  }
  if (error && typeof error === "object" && "message" in error) {
    return new Error(String(error.message));
  }
  return new Error("Android updater command failed");
}

async function invokeUpdater<T>(command: string, payload?: Record<string, unknown>): Promise<T> {
  try {
    const fullCommand = `${COMMAND_PREFIX}${command}`;
    return payload ? await invoke<T>(fullCommand, payload) : await invoke<T>(fullCommand);
  } catch (error) {
    throw normalizeNativeError(error);
  }
}

export const androidUpdateClient = {
  fetchManifest(manifestUrl: string): Promise<AndroidNativeManifest> {
    return invokeUpdater("fetchManifest", { manifestUrl });
  },

  getCurrentVersion(): Promise<string> {
    return invokeUpdater("getCurrentVersion");
  },

  startDownload(apkUrl: string, expectedSha256: string, version: string): Promise<string> {
    return invokeUpdater("startDownload", { apkUrl, expectedSha256, version });
  },

  getDownloadStatus(downloadId: string): Promise<AndroidDownloadStatus> {
    return invokeUpdater("getDownloadStatus", { downloadId });
  },

  installDownloadedUpdate(downloadId: string): Promise<void> {
    return invokeUpdater("installDownloadedUpdate", { downloadId });
  },

  getInstallCapability(): Promise<AndroidInstallCapability> {
    return invokeUpdater("getInstallCapability");
  },

  openInstallPermissionSettings(): Promise<PermissionSettingsTarget> {
    return invokeUpdater("openInstallPermissionSettings");
  },

  discardDownloadedUpdate(downloadId: string): Promise<void> {
    return invokeUpdater("discardDownloadedUpdate", { downloadId });
  },
};
