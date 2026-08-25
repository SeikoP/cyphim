import { invoke, isTauri } from "@tauri-apps/api/core";
import { registerOperationFailure, registerOperationRecovery } from "../recovery/operation-recovery";
import { beginOfflineDownload, completeOfflineDownload, failOfflineDownload, inferOfflineDownloadKind, removeOfflineDownload, updateOfflineDownload, type OfflineDownloadItem } from "../../services/offline-downloads";
import type {
  RuntimeDownloadProgressEvent,
  RuntimeDownloadRequest,
  RuntimeDownloadResult,
  RuntimeOfflinePlayableItem,
  RuntimeOfflineProgressStage,
} from "../api/types";
import { resolveOfflineDownloadProvider } from "./offline-provider";

let eventModulePromise: Promise<typeof import("@tauri-apps/api/event")> | null = null;

async function getEventModule() {
  if (!eventModulePromise) {
    eventModulePromise = import("@tauri-apps/api/event");
  }
  return eventModulePromise;
}

function getProgressLabel(stage: RuntimeOfflineProgressStage, percent: number, fallbackMessage?: string): string {
  if (fallbackMessage?.trim()) {
    return fallbackMessage.trim();
  }

  switch (stage) {
    case "preparing":
      return "Đang chuẩn bị nguồn tải...";
    case "downloading":
      return percent >= 100 ? "Đã tải xong dữ liệu HLS" : `Đang tải HLS về máy... ${percent}%`;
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
    step === "downloading" ||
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

export async function startRuntimeOfflineDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải offline chỉ hoạt động trong ứng dụng Tauri Desktop/Android.");
  }

  const provider = resolveOfflineDownloadProvider();
  const normalizedSourceUrl = typeof request.sourceUrl === "string" ? request.sourceUrl : String(request.sourceUrl || "");
  if (!normalizedSourceUrl.trim() || (request.sourceType !== "hls" && request.preferredKind !== "hls")) {
    throw new Error("Chỉ hỗ trợ tải nguồn HLS/m3u8.");
  }

  const task = beginOfflineDownload({
    movieSlug: request.movieSlug,
    movieName: request.movieName,
    episodeName: request.episodeName,
    posterUrl: request.posterUrl,
    sourceUrl: normalizedSourceUrl,
    sourceType: "hls",
    kind: "hls",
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
      progressLabel: "Đang chuẩn bị tải HLS...",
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

export async function deleteRuntimeOfflineItem(item: OfflineDownloadItem): Promise<void> {
  if (item.filePath && isTauri()) {
    await invoke("delete_offline_download", { path: item.filePath });
  }
  removeOfflineDownload(item.id);
}
