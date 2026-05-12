import { addAppNotification } from "./app-notifications";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import { formatEpisodeLabel } from "./text";
import type { OfflineSourceType } from "./offline-source";
import type {
    RuntimeOfflinePlaybackMode,
    RuntimeOfflineProgressStage,
    RuntimeOfflineStorageFormat,
    RuntimeStreamKind,
} from "../runtime/api/types";

const OFFLINE_DOWNLOADS_KEY = "cyphim_offline_downloads_v1";
const OFFLINE_DOWNLOADS_EVENT = "cyphim:offline-downloads-updated";

export type OfflineDownloadKind = "hls" | "media";
export type OfflineDownloadStatus = "downloading" | "completed" | "failed";

export interface OfflineDownloadItem {
    id: string;
    movieSlug: string;
    movieName: string;
    episodeName: string;
    episodeSlug?: string;
    posterUrl?: string;
    sourceUrl: string;
    sourceType: OfflineSourceType;
    filePath?: string;
    kind: OfflineDownloadKind;
    streamKind?: RuntimeStreamKind;
    storageFormat?: RuntimeOfflineStorageFormat;
    playbackMode?: RuntimeOfflinePlaybackMode;
    containerFormat?: "mp4" | "mkv";
    status: OfflineDownloadStatus;
    progressStage?: RuntimeOfflineProgressStage;
    progressLabel: string;
    progressPercent?: number; // 0-100
    errorMessage?: string;
    finalMimeHint?: string;
    failureCode?: string;
    failureStep?: RuntimeOfflineProgressStage;
    createdAt: number;
    updatedAt: number;
}

export function canOpenOfflineItemExternally(item: Pick<OfflineDownloadItem, "status" | "playbackMode" | "storageFormat" | "streamKind">): boolean {
    if (item.status !== "completed") {
        return false;
    }

    if (item.playbackMode && item.playbackMode !== "external-only") {
        return false;
    }

    return item.storageFormat === "media-file" && item.streamKind !== "hls";
}

export function needsOfflineRemuxRedownload(item: Pick<OfflineDownloadItem, "status" | "storageFormat" | "streamKind" | "playbackMode">): boolean {
    if (item.status !== "completed") {
        return false;
    }

    if (item.playbackMode && item.playbackMode !== "external-only") {
        return false;
    }

    return item.storageFormat === "hls-folder" || item.streamKind === "hls";
}

function looksLikeHlsPath(path: string): boolean {
    const normalized = path.trim().toLowerCase();
    return normalized.endsWith(".m3u8");
}

function looksLikeHlsSource(url: string): boolean {
    const normalized = url.trim().toLowerCase();
    return normalized.includes(".m3u8");
}

export function inferOfflineDownloadKind(item: Pick<OfflineDownloadItem, "kind" | "filePath" | "sourceUrl">): OfflineDownloadKind {
    if (item.filePath && looksLikeHlsPath(item.filePath)) {
        return "hls";
    }
    if (looksLikeHlsSource(item.sourceUrl)) {
        return "hls";
    }
    return item.kind;
}

function readOfflineDownloads(): OfflineDownloadItem[] {
    return safeLocalStorageGet<OfflineDownloadItem[]>(getScopedStorageKey(OFFLINE_DOWNLOADS_KEY), []);
}

function writeOfflineDownloads(items: OfflineDownloadItem[]) {
    safeLocalStorageSet(getScopedStorageKey(OFFLINE_DOWNLOADS_KEY), items.slice(0, 120));
    window.dispatchEvent(new CustomEvent(OFFLINE_DOWNLOADS_EVENT));
}

export function getOfflineDownloads(): OfflineDownloadItem[] {
    return readOfflineDownloads().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function beginOfflineDownload(input: {
    movieSlug: string;
    movieName: string;
    episodeName: string;
    episodeSlug?: string;
    posterUrl?: string;
    sourceUrl: string;
    sourceType: OfflineSourceType;
    kind: OfflineDownloadKind;
}) {
    const episodeKey = input.episodeSlug?.trim() || input.episodeName;
    const id = `${input.movieSlug}_${episodeKey}`;
    const items = getOfflineDownloads().filter(
        (item) => item.id !== id
    );
    const next: OfflineDownloadItem = {
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        filePath: "",
        errorMessage: "",
        failureCode: "",
        failureStep: undefined,
        progressLabel: "Đang chuẩn bị tải...",
        progressPercent: 0,
        progressStage: "preparing",
        playbackMode: "in-app",
        storageFormat: input.kind === "hls" ? "hls-folder" : "media-file",
        streamKind: input.kind === "hls" ? "hls" : "media",
        status: "downloading",
        ...input,
    };
    writeOfflineDownloads([next, ...items]);
    return next;
}

export function updateOfflineDownload(id: string, patch: Partial<OfflineDownloadItem>) {
    writeOfflineDownloads(
        getOfflineDownloads().map((item) => {
            if (item.id !== id) return item;
            const nextProgressPercent =
                typeof patch.progressPercent === "number" && typeof item.progressPercent === "number"
                    ? Math.max(item.progressPercent, patch.progressPercent)
                    : patch.progressPercent;
            return {
                ...item,
                ...patch,
                ...(typeof nextProgressPercent === "number" ? { progressPercent: nextProgressPercent } : {}),
                updatedAt: Date.now(),
            };
        })
    );
}

export function completeOfflineDownload(
    id: string,
    result: {
        filePath: string;
        storageFormat: RuntimeOfflineStorageFormat;
        streamKind: RuntimeStreamKind;
        playbackMode: RuntimeOfflinePlaybackMode;
        finalMimeHint?: string;
        containerFormat?: "mp4" | "mkv";
    }
) {
    const items = getOfflineDownloads();
    const target = items.find((item) => item.id === id);
    writeOfflineDownloads(
        items.map((item) =>
            item.id === id
                ? {
                    ...item,
                    filePath: result.filePath,
                    kind: result.streamKind === "hls" ? "hls" : "media",
                    streamKind: result.streamKind,
                    storageFormat: result.storageFormat,
                    playbackMode: result.playbackMode,
                    finalMimeHint: result.finalMimeHint,
                    containerFormat: result.containerFormat,
                    status: "completed",
                    progressLabel: "Đã tải xong",
                    progressPercent: 100,
                    progressStage: "completed",
                    errorMessage: "",
                    failureCode: "",
                    failureStep: undefined,
                    updatedAt: Date.now(),
                }
                : item
        )
    );
    if (target) {
        addAppNotification({
            type: "download",
            title: "Tải phim hoàn tất",
            message: `${target.movieName} - ${formatEpisodeLabel(target.episodeName)} đã sẵn sàng để xem offline.`,
            movieSlug: target.movieSlug,
            episodeName: target.episodeName,
            movieName: target.movieName,
            posterUrl: target.posterUrl || "",
            actionHref: "/tai-xuong",
            contextLabel: "Tải xuống",
        });
    }
}

export function failOfflineDownload(
    id: string,
    error: {
        message: string;
        code?: string;
        step?: RuntimeOfflineProgressStage;
    }
) {
    const items = getOfflineDownloads();
    const target = items.find((item) => item.id === id);
    writeOfflineDownloads(
        items.map((item) =>
            item.id === id
                ? {
                    ...item,
                    status: "failed",
                    progressLabel: "Tải thất bại",
                    progressStage: "failed",
                    errorMessage: error.message,
                    failureCode: error.code,
                    failureStep: error.step,
                    updatedAt: Date.now(),
                }
                : item
        )
    );
    if (target) {
        addAppNotification({
            type: "download",
            title: "Tải phim thất bại",
            message: `${target.movieName} - ${formatEpisodeLabel(target.episodeName)}: ${error.message}`,
            movieSlug: target.movieSlug,
            episodeName: target.episodeName,
            movieName: target.movieName,
            posterUrl: target.posterUrl || "",
            actionHref: "/tai-xuong",
            contextLabel: "Tải xuống",
        });
    }
}

export function removeOfflineDownload(id: string) {
    writeOfflineDownloads(getOfflineDownloads().filter((item) => item.id !== id));
}

export function recoverStaleOfflineDownloads(maxAgeMs = 30 * 60 * 1000) {
    const now = Date.now();
    const items = getOfflineDownloads();
    let changed = false;

    const nextItems = items.map((item) => {
        if (item.status !== "downloading") return item;
        if (now - item.updatedAt < maxAgeMs) return item;
        changed = true;
        return {
            ...item,
            status: "failed" as const,
            progressStage: "failed" as const,
            progressLabel: "Tác vụ tải bị gián đoạn. Hãy thử lại.",
            failureCode: item.failureCode || "interrupted",
            failureStep: item.failureStep || "downloading",
            errorMessage: item.errorMessage || "Ứng dụng đã khởi động lại hoặc tác vụ tải bị dừng giữa chừng.",
            updatedAt: now,
        };
    });

    if (changed) {
        writeOfflineDownloads(nextItems);
    }
}

export function onOfflineDownloadsUpdated(listener: () => void): () => void {
    const onStorage = (event: StorageEvent) => {
        if (!event.key || event.key === getScopedStorageKey(OFFLINE_DOWNLOADS_KEY)) {
            listener();
        }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(OFFLINE_DOWNLOADS_EVENT, listener);
    return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(OFFLINE_DOWNLOADS_EVENT, listener);
    };
}
