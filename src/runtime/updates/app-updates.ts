import packageInfo from "../../../package.json";
import { isTauri } from "@tauri-apps/api/core";
import { useSyncExternalStore } from "react";
import type { AppRuntimeConfig } from "../config/app-config";
import {
  isNewerAppVersion,
  normalizeAndroidUpdateManifest,
  type AndroidUpdateManifest,
} from "./app-update-version";
import { androidUpdateClient } from "./android-update-client";
import {
  autoDownloadAndroidUpdate,
  requestAndroidUpdateInstall,
  retryAndroidUpdateInstall,
} from "./android-update-orchestrator";
import type { AndroidDownloadStatus, AndroidNativeManifest } from "./android-update-types";
import { subscribeAndroidPermissionResume } from "./android-permission-resume";

export type AppUpdatePhase =
  | "idle"
  | "checking"
  | "available"
  | "downloading"
  | "verifying"
  | "ready"
  | "installing"
  | "permission-required"
  | "installed"
  | "up-to-date"
  | "unsupported"
  | "error";

export type AppUpdatePlatform = "desktop" | "android" | "web";
export interface AppUpdateState {
  phase: AppUpdatePhase;
  platform: AppUpdatePlatform;
  currentVersion: string | null;
  latestVersion: string | null;
  releaseNotes: string;
  releaseDate: string;
  releaseUrl: string;
  apkUrl: string;
  sha256: string;
  downloadId: string;
  downloadProgress: number;
  errorMessage: string;
  lastCheckedAt: number | null;
}
type UpdateListener = () => void;
type DesktopUpdate = Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater")["check"]>>;

const LAST_CHECKED_KEY = "cyphim_app_update_last_checked_v1";
const ANDROID_MANIFEST_URL = import.meta.env.VITE_CYPHIM_ANDROID_UPDATE_MANIFEST_URL
  || "https://github.com/SeikoP/Cyphim-releases/releases/latest/download/android-latest.json";
const RELEASE_PAGE_URL = import.meta.env.VITE_CYPHIM_RELEASE_PAGE_URL || "";
const BUNDLED_APP_VERSION = typeof packageInfo.version === "string" ? packageInfo.version : null;
const listeners = new Set<UpdateListener>();
let pendingDesktopUpdate: DesktopUpdate = null;
let currentAndroidDownloadId = "";
let androidPermissionResumeCleanup: (() => void) | null = null;
let updateCheckStarted = false;
let updateCheckInFlight: Promise<void> | null = null;

let currentState: AppUpdateState = {
  phase: "idle",
  platform: "web",
  currentVersion: null,
  latestVersion: null,
  releaseNotes: "",
  releaseDate: "",
  releaseUrl: RELEASE_PAGE_URL,
  apkUrl: "",
  sha256: "",
  downloadId: "",
  downloadProgress: 0,
  errorMessage: "",
  lastCheckedAt: readLastCheckedAt(),
};

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}
function setUpdateState(patch: Partial<AppUpdateState>): void {
  currentState = { ...currentState, ...patch };
  emit();
}
function readLastCheckedAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_CHECKED_KEY);
    const value = raw ? Number(raw) : NaN;
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}
function writeLastCheckedAt(value: number): void {
  try {
    localStorage.setItem(LAST_CHECKED_KEY, String(value));
  } catch {
    return;
  }
}
function markCheckedAt(): number {
  const checkedAt = Date.now();
  writeLastCheckedAt(checkedAt);
  return checkedAt;
}

// Chuyển lỗi kỹ thuật của updater/mạng thành thông báo tiếng Việt dễ hiểu.
export function describeUpdateError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (!raw) return fallback;
  if (/404|not found/i.test(raw)) return "Chưa tìm thấy thông tin bản phát hành mới. Hãy thử lại sau.";
  if (/timed? ?out|timeout/i.test(raw)) return "Máy chủ cập nhật phản hồi quá chậm. Hãy kiểm tra mạng rồi thử lại.";
  if (/network|fetch|dns|connect|offline|error sending request|os error/i.test(raw)) {
    return "Không kết nối được máy chủ cập nhật. Hãy kiểm tra mạng rồi thử lại.";
  }
  if (/signature|pubkey|public key/i.test(raw)) return "Không xác minh được chữ ký bản cập nhật. Hãy tải bản mới từ trang release.";
  return raw;
}

export function getAppUpdateStatus(): AppUpdateState {
  return currentState;
}

export function subscribeAppUpdateStatus(listener: UpdateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppUpdateStatus(): AppUpdateState {
  return useSyncExternalStore(subscribeAppUpdateStatus, getAppUpdateStatus, getAppUpdateStatus);
}

async function getCurrentAppVersion(): Promise<string | null> {
  if (BUNDLED_APP_VERSION) {
    return BUNDLED_APP_VERSION;
  }

  if (!isTauri()) return null;
  const { getVersion } = await import("@tauri-apps/api/app");
  return getVersion();
}

async function openExternalUrl(url: string): Promise<void> {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
    return;
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

async function checkDesktopUpdate(): Promise<void> {
  const [{ check }, currentVersion] = await Promise.all([
    import("@tauri-apps/plugin-updater"),
    getCurrentAppVersion(),
  ]);

  const update = await check({ timeout: 30000 });
  const checkedAt = markCheckedAt();

  if (!update) {
    pendingDesktopUpdate = null;
    setUpdateState({
      phase: "up-to-date",
      currentVersion,
      latestVersion: null,
      releaseNotes: "",
      releaseDate: "",
      downloadProgress: 0,
      errorMessage: "",
      lastCheckedAt: checkedAt,
    });
    return;
  }

  pendingDesktopUpdate = update;
  setUpdateState({
    phase: "available",
    currentVersion: update.currentVersion || currentVersion,
    latestVersion: update.version,
    releaseNotes: update.body || "",
    releaseDate: update.date || "",
    releaseUrl: RELEASE_PAGE_URL,
    downloadProgress: 0,
    errorMessage: "",
    lastCheckedAt: checkedAt,
  });
}

function toNativeManifest(manifest: AndroidUpdateManifest): AndroidNativeManifest {
  if (!manifest.apkUrl || !manifest.sha256) {
    throw new Error("Android update manifest thiếu APK URL hoặc SHA-256.");
  }
  return {
    version: manifest.version,
    notes: manifest.notes || "",
    pubDate: manifest.pubDate || "",
    releaseUrl: manifest.releaseUrl || RELEASE_PAGE_URL,
    apkUrl: manifest.apkUrl,
    sha256: manifest.sha256,
  };
}

function applyAndroidDownloadStatus(status: AndroidDownloadStatus): void {
  currentAndroidDownloadId = status.id;
  const progress = status.totalBytes > 0
    ? Math.min(100, Math.round((status.downloadedBytes / status.totalBytes) * 100))
    : 0;
  setUpdateState({
    phase: status.phase,
    downloadId: status.id,
    downloadProgress: progress,
    errorMessage: status.errorMessage,
  });
}

async function downloadAndroidUpdate(manifest: AndroidNativeManifest): Promise<void> {
  const result = await autoDownloadAndroidUpdate(manifest, applyAndroidDownloadStatus);
  currentAndroidDownloadId = result.downloadId;
  setUpdateState({
    phase: "ready",
    downloadId: result.downloadId,
    downloadProgress: 100,
  });
}

async function checkAndroidUpdate(): Promise<void> {
  const currentVersion = await androidUpdateClient.getCurrentVersion();
  const manifest = normalizeAndroidUpdateManifest(
    await androidUpdateClient.fetchManifest(ANDROID_MANIFEST_URL),
  );
  const checkedAt = markCheckedAt();
  if (!manifest) {
    throw new Error("Android update manifest không hợp lệ.");
  }

  const hasUpdate = Boolean(currentVersion && isNewerAppVersion(manifest.version, currentVersion));
  setUpdateState({
    phase: hasUpdate ? "available" : "up-to-date",
    currentVersion,
    latestVersion: hasUpdate ? manifest.version : null,
    releaseNotes: manifest.notes || "",
    releaseDate: manifest.pubDate || "",
    releaseUrl: manifest.releaseUrl || RELEASE_PAGE_URL,
    apkUrl: manifest.apkUrl || "",
    sha256: manifest.sha256 || "",
    downloadId: "",
    downloadProgress: 0,
    errorMessage: "",
    lastCheckedAt: checkedAt,
  });
  if (hasUpdate) {
    await downloadAndroidUpdate(toNativeManifest(manifest));
  }
}

export function checkForAppUpdate(config: AppRuntimeConfig): Promise<void> {
  // Tránh chạy chồng khi tự kiểm tra và bấm kiểm tra thủ công cùng lúc.
  if (updateCheckInFlight) return updateCheckInFlight;
  const run = runAppUpdateCheck(config).finally(() => {
    updateCheckInFlight = null;
  });
  updateCheckInFlight = run;
  return run;
}

async function runAppUpdateCheck(config: AppRuntimeConfig): Promise<void> {
  const platform: AppUpdatePlatform =
    config.device === "android" ? "android" : config.device === "desktop" ? "desktop" : "web";

  setUpdateState({
    phase: "checking",
    platform,
    downloadProgress: 0,
    errorMessage: "",
  });

  if (!isTauri() || platform === "web") {
    setUpdateState({
      phase: "unsupported",
      currentVersion: null,
      errorMessage: "Cập nhật ứng dụng chỉ hoạt động trong bản Tauri.",
    });
    return;
  }

  try {
    if (platform === "android") {
      await checkAndroidUpdate();
      return;
    }

    await checkDesktopUpdate();
  } catch (error) {
    pendingDesktopUpdate = null;
    setUpdateState({
      phase: "error",
      currentVersion: await getCurrentAppVersion().catch(() => null),
      errorMessage: describeUpdateError(error, "Không kiểm tra được bản cập nhật."),
      lastCheckedAt: markCheckedAt(),
    });
  }
}

export function startAppUpdateChecks(config: AppRuntimeConfig): () => void {
  if (updateCheckStarted) return () => undefined;
  updateCheckStarted = true;

  const timer = window.setTimeout(() => {
    void checkForAppUpdate(config);
  }, config.deferredServices ? 1600 : 700);

  return () => {
    window.clearTimeout(timer);
    // Cho phép khởi động lại (React StrictMode / mount lại) thay vì bỏ qua kiểm tra vĩnh viễn.
    updateCheckStarted = false;
  };
}

export async function installAvailableDesktopUpdate(): Promise<void> {
  if (!pendingDesktopUpdate) {
    throw new Error("Không có bản cập nhật desktop đang chờ cài.");
  }

  let downloadedBytes = 0;
  let contentLength = 0;
  setUpdateState({ phase: "downloading", downloadProgress: 0, errorMessage: "" });

  try {
    await pendingDesktopUpdate.downloadAndInstall((event) => {
      if (event.event === "Started") {
        contentLength = event.data.contentLength || 0;
        downloadedBytes = 0;
        setUpdateState({ phase: "downloading", downloadProgress: 0 });
        return;
      }

      if (event.event === "Progress") {
        downloadedBytes += event.data.chunkLength;
        const progress = contentLength > 0
          ? Math.min(99, Math.round((downloadedBytes / contentLength) * 100))
          : 0;
        setUpdateState({ phase: "downloading", downloadProgress: progress });
        return;
      }

      setUpdateState({ phase: "installing", downloadProgress: 100 });
    }, { timeout: 120000 });

    pendingDesktopUpdate = null;
    setUpdateState({ phase: "installed", downloadProgress: 100 });

    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (error) {
    setUpdateState({
      phase: "error",
      errorMessage: describeUpdateError(error, "Không cài được bản cập nhật."),
    });
  }
}

export async function openAndroidUpdateDownload(): Promise<void> {
  const downloadId = currentAndroidDownloadId || currentState.downloadId;
  if (downloadId) {
    androidPermissionResumeCleanup?.();
    androidPermissionResumeCleanup = null;

    try {
      const phase = await requestAndroidUpdateInstall(downloadId);
      if (phase === "permission-required") {
        const resume = () => {
          androidPermissionResumeCleanup?.();
          androidPermissionResumeCleanup = null;
          void retryAndroidUpdateInstallAfterPermission();
        };
        androidPermissionResumeCleanup = subscribeAndroidPermissionResume(resume);
      }
      setUpdateState({
        phase,
        errorMessage: phase === "permission-required"
          ? "Hãy cấp quyền Cài ứng dụng không rõ nguồn gốc cho CyPhim. Sau đó quay lại, app sẽ tự tiếp tục."
          : "",
      });
    } catch (error) {
      setUpdateState({
        phase: "error",
        errorMessage: error instanceof Error ? error.message : "Không cài được bản cập nhật Android.",
      });
    }
    return;
  }

  const targetUrl = currentState.apkUrl || currentState.releaseUrl;
  if (!targetUrl) {
    setUpdateState({
      phase: "error",
      errorMessage: "Không tìm thấy link tải APK hoặc trang release.",
    });
    return;
  }

  await openExternalUrl(targetUrl);
}

async function retryAndroidUpdateInstallAfterPermission(): Promise<void> {
  const downloadId = currentAndroidDownloadId || currentState.downloadId;
  if (!downloadId) return;
  try {
    const phase = await retryAndroidUpdateInstall(downloadId);
    setUpdateState({
      phase,
      errorMessage: phase === "permission-required"
        ? "Chưa nhận được quyền Cài ứng dụng không rõ nguồn gốc. Hãy bấm \"Cho phép cài đặt\" để mở lại phần cấp quyền."
        : "",
    });
  } catch (error) {
    setUpdateState({
      phase: "error",
      errorMessage: error instanceof Error ? error.message : "Không cài được bản cập nhật Android.",
    });
  }
}

export async function openAppUpdateReleasePage(): Promise<void> {
  const targetUrl = currentState.releaseUrl || currentState.apkUrl;
  if (!targetUrl) return;
  await openExternalUrl(targetUrl);
}
