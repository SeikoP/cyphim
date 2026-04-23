import { getOfflineDownloads } from "../../services/offline-downloads";
import type {
  MediaRuntimePlaybackRequest,
  RuntimeDownloadRequest,
  RuntimeDownloadResult,
  RuntimeOfflinePlayableItem,
  RuntimePlaybackSession,
  RuntimeProgressPayload,
  RuntimeResumeRecord,
} from "./types";
import { resolvePlaybackSource } from "../core/source-resolver";
import { prepareHlsStream } from "../core/stream-gateway";
import { deleteRuntimeOfflineItem, openRuntimeOfflineItem, startRuntimeOfflineDownload } from "../offline/download-manager";
import { RuntimePlaybackController } from "../player/playback-controller";
import { persistRuntimeProgress, readRuntimeResume } from "../progress/timestamp-store";

class MediaRuntimeApi {
  async openPlayback(request: MediaRuntimePlaybackRequest): Promise<RuntimePlaybackSession & { cleanup?: () => void }> {
    const resume = readRuntimeResume(request.mediaId, request.movieSlug, request.episodeName, request.resumeAt);
    const session = resolvePlaybackSource(request, resume.position);

    if (session.streamKind !== "hls") {
      return session;
    }

    const prepared = await prepareHlsStream(session.streamUrl);
    return {
      ...session,
      streamUrl: prepared.streamUrl,
      cleanup: prepared.cleanup,
    };
  }

  getResume(request: Pick<MediaRuntimePlaybackRequest, "mediaId" | "movieSlug" | "episodeName" | "resumeAt">): RuntimeResumeRecord {
    return readRuntimeResume(request.mediaId, request.movieSlug, request.episodeName, request.resumeAt);
  }

  async reportPlaybackPosition(payload: RuntimeProgressPayload): Promise<void> {
    await persistRuntimeProgress(payload);
  }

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

  createPlaybackController(
    request: MediaRuntimePlaybackRequest,
    context: import("./types").RuntimePlayerContext
  ): RuntimePlaybackController {
    return new RuntimePlaybackController(this, request, context);
  }
}

export const mediaRuntime = new MediaRuntimeApi();
