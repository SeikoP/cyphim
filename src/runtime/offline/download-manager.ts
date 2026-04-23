import { invoke, isTauri } from "@tauri-apps/api/core";
import { beginOfflineDownload, completeOfflineDownload, failOfflineDownload, inferOfflineDownloadKind, removeOfflineDownload, updateOfflineDownload, type OfflineDownloadItem } from "../../services/offline-downloads";
import type { RuntimeDownloadRequest, RuntimeDownloadResult, RuntimeOfflinePlayableItem } from "../api/types";

let eventModulePromise: Promise<typeof import("@tauri-apps/api/event")> | null = null;

async function getEventModule() {
  if (!eventModulePromise) {
    eventModulePromise = import("@tauri-apps/api/event");
  }
  return eventModulePromise;
}

export async function startRuntimeOfflineDownload(request: RuntimeDownloadRequest): Promise<RuntimeDownloadResult> {
  if (!isTauri()) {
    throw new Error("Tải offline chỉ hoạt động trong ứng dụng Tauri Desktop/Android.");
  }

  const task = beginOfflineDownload({
    movieSlug: request.movieSlug,
    movieName: request.movieName,
    episodeName: request.episodeName,
    posterUrl: request.posterUrl,
    sourceUrl: request.sourceUrl,
    kind: request.preferredKind || (request.sourceUrl.toLowerCase().includes(".m3u8") ? "hls" : "media"),
  });

  const { listen } = await getEventModule();
  const unlisten = await listen<{ id: string; percent: number }>("download-progress", (event) => {
    if (event.payload.id !== task.id) return;
    updateOfflineDownload(task.id, {
      progressPercent: event.payload.percent,
      progressLabel: `Đang tải... ${event.payload.percent}%`,
    });
  });

  try {
    updateOfflineDownload(task.id, {
      progressLabel: "Đang tải qua media runtime...",
      progressPercent: 0,
    });

    const savedPath = await invoke<string>("download_video_offline", {
      url: request.sourceUrl,
      fileName: `${request.movieSlug}_${request.episodeName}`,
      downloadId: task.id,
    });
    completeOfflineDownload(task.id, savedPath);
    return {
      downloadId: task.id,
      savedPath,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tải offline thất bại.";
    failOfflineDownload(task.id, message);
    throw new Error(message);
  } finally {
    unlisten();
  }
}

export async function openRuntimeOfflineItem(item: OfflineDownloadItem): Promise<RuntimeOfflinePlayableItem> {
  if (!item.filePath || !isTauri()) {
    throw new Error("Không thể mở bản tải offline.");
  }

  const kind = inferOfflineDownloadKind(item);
  const playbackPath = kind === "hls"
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
    streamKind: kind,
    streamUrl: convertFileSrc(playbackPath),
  };
}

export async function deleteRuntimeOfflineItem(item: OfflineDownloadItem): Promise<void> {
  if (item.filePath && isTauri()) {
    await invoke("delete_offline_download", { path: item.filePath });
  }
  removeOfflineDownload(item.id);
}
