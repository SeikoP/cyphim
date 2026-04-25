import { addAppNotification } from "./app-notifications";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import { formatEpisodeLabel } from "./text";

const OFFLINE_DOWNLOADS_KEY = "cyphim_offline_downloads_v1";
const OFFLINE_DOWNLOADS_EVENT = "cyphim:offline-downloads-updated";

export type OfflineDownloadKind = "hls" | "media";
export type OfflineDownloadStatus = "downloading" | "completed" | "failed";

export interface OfflineDownloadItem {
    id: string;
    movieSlug: string;
    movieName: string;
    episodeName: string;
    posterUrl?: string;
    sourceUrl: string;
    filePath?: string;
    kind: OfflineDownloadKind;
    status: OfflineDownloadStatus;
    progressLabel: string;
    progressPercent?: number; // 0-100
    errorMessage?: string;
    createdAt: number;
    updatedAt: number;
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
    posterUrl?: string;
    sourceUrl: string;
    kind: OfflineDownloadKind;
}) {
    const items = getOfflineDownloads().filter(
        (item) => !(item.movieSlug === input.movieSlug && item.episodeName === input.episodeName)
    );
    const next: OfflineDownloadItem = {
        id: `${input.movieSlug}_${input.episodeName}`,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        filePath: "",
        errorMessage: "",
        progressLabel: "Đang chuẩn bị tải...",
        progressPercent: 0,
        status: "downloading",
        ...input,
    };
    writeOfflineDownloads([next, ...items]);
    return next;
}

export function updateOfflineDownload(id: string, patch: Partial<OfflineDownloadItem>) {
    writeOfflineDownloads(
        getOfflineDownloads().map((item) =>
            item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item
        )
    );
}

export function completeOfflineDownload(id: string, filePath: string) {
    const items = getOfflineDownloads();
    const target = items.find((item) => item.id === id);
    writeOfflineDownloads(
        items.map((item) =>
            item.id === id
                ? {
                    ...item,
                    filePath,
                    kind: looksLikeHlsPath(filePath) ? "hls" : "media",
                    status: "completed",
                    progressLabel: "Đã tải xong",
                    progressPercent: 100,
                    errorMessage: "",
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

export function failOfflineDownload(id: string, errorMessage: string) {
    const items = getOfflineDownloads();
    const target = items.find((item) => item.id === id);
    writeOfflineDownloads(
        items.map((item) =>
            item.id === id
                ? {
                    ...item,
                    status: "failed",
                    progressLabel: "Tải thất bại",
                    errorMessage,
                    updatedAt: Date.now(),
                }
                : item
        )
    );
    if (target) {
        addAppNotification({
            type: "download",
            title: "Tải phim thất bại",
            message: `${target.movieName} - ${formatEpisodeLabel(target.episodeName)}: ${errorMessage}`,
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
            progressLabel: "Tác vụ tải bị gián đoạn. Hãy thử lại.",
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
