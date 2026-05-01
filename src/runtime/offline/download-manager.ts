import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { openPath } from "@tauri-apps/plugin-opener";
import { registerOperationFailure, registerOperationRecovery } from "../recovery/operation-recovery";
import { beginOfflineDownload, completeOfflineDownload, failOfflineDownload, inferOfflineDownloadKind, removeOfflineDownload, updateOfflineDownload, type OfflineDownloadItem } from "../../services/offline-downloads";
import type {
  RuntimeNativePlayerCheckpoint,
  RuntimeNativePlayerLaunchRequest,
  RuntimeNativePlayerResult,
  RuntimeDownloadProgressEvent,
  RuntimeDownloadRequest,
  RuntimeDownloadResult,
  RuntimeOfflinePlayableItem,
  RuntimeOfflineProgressStage,
} from "../api/types";
import { resolveOfflineDownloadProvider } from "./offline-provider";

let eventModulePromise: Promise<typeof import("@tauri-apps/api/event")> | null = null;

const NATIVE_PLAYER_LAUNCH_TARGETS = [
  "plugin:nativePlayer|launch",
  "plugin:native-player|launch",
  "plugin:native_player|launch",
];

const NATIVE_PLAYER_EXTERNAL_TARGETS = [
  "plugin:nativePlayer|openExternal",
  "plugin:native-player|openExternal",
  "plugin:native_player|openExternal",
  "plugin:nativePlayer|open_external",
  "plugin:native-player|open_external",
  "plugin:native_player|open_external",
];

let activeNativePlayerLaunch: {
  key: string;
  promise: Promise<RuntimeNativePlayerResult>;
} | null = null;

function createNativePlayerLaunchKey(request: RuntimeNativePlayerLaunchRequest): string {
  return [
    request.movieSlug,
    request.episodeSlug || request.episodeName,
    request.sourceKind,
    request.sourceUrl,
  ].join("::");
}

async function getEventModule() {
  if (!eventModulePromise) {
    eventModulePromise = import("@tauri-apps/api/event");
  }
  return eventModulePromise;
}

export async function launchRuntimeNativePlayer(
  request: RuntimeNativePlayerLaunchRequest,
  options?: { onProgress?: (checkpoint: RuntimeNativePlayerCheckpoint) => void }
): Promise<RuntimeNativePlayerResult> {
  if (!isTauri()) {
    throw new Error("Trình phát Android chỉ hoạt động trong ứng dụng Tauri Android.");
  }

  const launchKey = createNativePlayerLaunchKey(request);
  if (activeNativePlayerLaunch) {
    if (activeNativePlayerLaunch.key === launchKey) {
      return activeNativePlayerLaunch.promise;
    }
    throw new Error("Trình phát Android đang mở.");
  }

  const progressChannel = new Channel<RuntimeNativePlayerCheckpoint>((checkpoint) => {
    options?.onProgress?.(checkpoint);
  });
  const launchPromise = invokeFirstAvailable<RuntimeNativePlayerResult>(NATIVE_PLAYER_LAUNCH_TARGETS, {
    sourceKind: request.sourceKind,
    sourceUrl: request.sourceUrl,
    title: request.title,
    resumeAt: request.resumeAt ?? 0,
    movieSlug: request.movieSlug,
    movieName: request.movieName,
    posterUrl: request.posterUrl || null,
    episodeName: request.episodeName,
    episodeSlug: request.episodeSlug || null,
    serverName: request.serverName || "",
    episodes: request.episodes || [],
    currentEpisodeIndex: request.currentEpisodeIndex ?? -1,
    nextEpisode: request.nextEpisode || null,
    prevEpisode: request.prevEpisode || null,
    progressChannel,
  }, true).then((result) => {
    if (result.status === "error") {
      throw new Error(result.error || "Trình phát Android không mở được nguồn video này.");
    }

    return result;
  }).finally(() => {
    if (activeNativePlayerLaunch?.promise === launchPromise) {
      activeNativePlayerLaunch = null;
    }
  });

  activeNativePlayerLaunch = {
    key: launchKey,
    promise: launchPromise,
  };
  return launchPromise;
}

function getProgressLabel(stage: RuntimeOfflineProgressStage, percent: number, fallbackMessage?: string): string {
  if (fallbackMessage?.trim()) {
    return fallbackMessage.trim();
  }

  switch (stage) {
    case "preparing":
      return "Đang chuẩn bị nguồn tải...";
    case "resolving":
      return "Đang resolve nguồn video...";
    case "downloading":
      return percent >= 100 ? "Đã tải xong dữ liệu nguồn" : `Đang tải file về máy... ${percent}%`;
    case "remuxing":
      return "Đang remux sang file phát ổn định...";
    case "finalizing":
      return "Đang hoàn tất file offline...";
    case "completed":
      return "Đã tải xong";
    case "failed":
      return "Tải thất bại";
    default:
      return "Đang tải...";
  }
}

function parseOfflineRuntimeError(raw: unknown): {
  message: string;
  code?: string;
  step?: RuntimeOfflineProgressStage;
} {
  const fallbackMessage = raw instanceof Error ? raw.message : typeof raw === "string" ? raw : "Tải offline thất bại.";
  const marker = "offline_error::";
  if (!fallbackMessage.startsWith(marker)) {
    return { message: fallbackMessage };
  }

  const payload = fallbackMessage.slice(marker.length);
  const [code = "", step = "", ...messageParts] = payload.split("::");
  const message = messageParts.join("::").trim() || "Tải offline thất bại.";

  const normalizedStep = (
    step === "preparing" ||
    step === "resolving" ||
    step === "downloading" ||
    step === "remuxing" ||
    step === "finalizing" ||
    step === "completed" ||
    step === "failed"
  )
    ? step
    : undefined;

  return {
    message,
    code: code || undefined,
    step: normalizedStep,
  };
}

async function invokeFirstAvailable<T>(targets: string[], args: Record<string, unknown>, wrapArgs = false): Promise<T> {
  let lastError: unknown = null;
  for (const target of targets) {
    try {
      return await invoke<T>(target, wrapArgs ? { args } : args);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError || "Không gọi được Android native plugin."));
}

function getOfflineMimeType(item: OfflineDownloadItem): string {
  if (item.finalMimeHint) {
    return item.finalMimeHint;
  }
  if (item.containerFormat === "mkv") {
    return "video/x-matroska";
  }
  if (item.streamKind === "mpegts") {
    return "video/mp2t";
  }
  return "video/mp4";
}

export async function startRuntimeOfflineDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải offline chỉ hoạt động trong ứng dụng Tauri Desktop/Android.");
  }

  const provider = resolveOfflineDownloadProvider();
  const normalizedSourceUrl = typeof request.sourceUrl === "string" ? request.sourceUrl : String(request.sourceUrl || "");
  const prefersHls = normalizedSourceUrl.toLowerCase().includes(".m3u8");

  const task = beginOfflineDownload({
    movieSlug: request.movieSlug,
    movieName: request.movieName,
    episodeName: request.episodeName,
    posterUrl: request.posterUrl,
    sourceUrl: normalizedSourceUrl,
    sourceType: request.sourceType || (prefersHls ? "hls" : "media"),
    kind: request.preferredKind || (prefersHls ? "hls" : "media"),
  });

  const { listen } = await getEventModule();
  const unlisten = await listen<RuntimeDownloadProgressEvent>("download-progress", (event) => {
    if (event.payload.id !== task.id) return;
    updateOfflineDownload(task.id, {
      progressPercent: event.payload.percent,
      progressStage: event.payload.stage,
      progressLabel: getProgressLabel(event.payload.stage, event.payload.percent, event.payload.message),
    });
  });

  try {
    updateOfflineDownload(task.id, {
      progressStage: "preparing",
      progressLabel: provider.id === "android-native" ? "Đang kiểm tra runtime tải offline..." : `Đang tải qua ${provider.id}...`,
      progressPercent: 0,
    });

    const result = await provider.startDownload({
      ...request,
      mediaId: task.id,
    });
    completeOfflineDownload(task.id, {
      filePath: result.savedPath,
      storageFormat: result.storageFormat,
      streamKind: result.streamKind,
      playbackMode: result.playbackMode,
      finalMimeHint: result.finalMimeHint,
      containerFormat: result.containerFormat,
    });
    registerOperationRecovery("offline-download");
    return result;
  } catch (error) {
    const parsedError = parseOfflineRuntimeError(error);
    failOfflineDownload(task.id, parsedError);
    registerOperationFailure("offline-download", error);
    throw new Error(parsedError.message);
  } finally {
    unlisten();
  }
}

export async function openRuntimeOfflineItem(item: OfflineDownloadItem): Promise<RuntimeOfflinePlayableItem> {
  if (!item.filePath || !isTauri()) {
    throw new Error("Không thể mở bản tải offline.");
  }

  const inferredKind = inferOfflineDownloadKind(item);
  const inspectedKind = await invoke<RuntimeOfflinePlayableItem["streamKind"]>("inspect_offline_media_kind", {
    path: item.filePath,
  }).catch(() => inferredKind);
  const playbackPath = inspectedKind === "hls"
    ? await invoke<string>("resolve_offline_playback_path", { path: item.filePath })
    : item.filePath;
  const { convertFileSrc } = await import("@tauri-apps/api/core");

  return {
    mediaId: `${item.movieSlug}__${item.episodeName}`,
    movieSlug: item.movieSlug,
    movieName: item.movieName,
    episodeName: item.episodeName,
    posterUrl: item.posterUrl,
    downloadId: item.id,
    filePath: playbackPath,
    streamKind: inspectedKind,
    streamUrl: convertFileSrc(playbackPath),
  };
}

export async function openRuntimeOfflineItemInNativePlayer(item: OfflineDownloadItem): Promise<RuntimeNativePlayerResult> {
  if (!item.filePath || !isTauri()) {
    throw new Error("Không thể mở bản tải offline.");
  }

  if (item.storageFormat === "hls-folder" || item.streamKind === "hls") {
    throw new Error("Bản tải cũ đang ở dạng HLS folder. Hãy tải lại để remux ra file media rồi mở bằng trình phát Android.");
  }

  const inspectedKind = await invoke<RuntimeOfflinePlayableItem["streamKind"]>("inspect_offline_media_kind", {
    path: item.filePath,
  }).catch(() => item.streamKind || inferOfflineDownloadKind(item));
  const result = await launchRuntimeNativePlayer({
    mediaId: `${item.movieSlug}__${item.episodeName}`,
    sourceKind: inspectedKind,
    sourceUrl: item.filePath,
    title: `${item.movieName} - ${item.episodeName}`,
    resumeAt: 0,
    movieSlug: item.movieSlug,
    movieName: item.movieName,
    posterUrl: item.posterUrl || undefined,
    episodeName: item.episodeName,
    episodeSlug: undefined,
    serverName: "Offline",
    nextEpisode: null,
    prevEpisode: null,
  });

  return result;
}

export async function deleteRuntimeOfflineItem(item: OfflineDownloadItem): Promise<void> {
  if (item.filePath && isTauri()) {
    await invoke("delete_offline_download", { path: item.filePath });
  }
  removeOfflineDownload(item.id);
}

export async function openRuntimeOfflineItemExternally(item: OfflineDownloadItem): Promise<void> {
  if (!item.filePath || !isTauri()) {
    throw new Error("Không thể mở file đã tải bằng ứng dụng khác.");
  }

  if (item.storageFormat === "hls-folder" || item.streamKind === "hls") {
    throw new Error("Bản tải cũ đang ở dạng HLS folder. Hãy tải lại để remux ra file media rồi mở bằng ứng dụng Android.");
  }

  try {
    await invokeFirstAvailable<void>(NATIVE_PLAYER_EXTERNAL_TARGETS, {
      path: item.filePath,
      mimeType: getOfflineMimeType(item),
    }, true);
    return;
  } catch {
    // Desktop and older Android builds can still use the standard opener plugin.
  }

  await openPath(item.filePath);
}
