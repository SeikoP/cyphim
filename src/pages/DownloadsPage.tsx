import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getOfflineDownloads, inferOfflineDownloadKind, onOfflineDownloadsUpdated, removeOfflineDownload, type OfflineDownloadItem } from "../services/offline-downloads";

export function DownloadsPage() {
    const navigate = useNavigate();
    const [items, setItems] = useState<OfflineDownloadItem[]>(getOfflineDownloads());
    const [busyId, setBusyId] = useState("");

    useEffect(() => {
        const sync = () => setItems(getOfflineDownloads());
        sync();
        return onOfflineDownloadsUpdated(sync);
    }, []);

    const activeItems = useMemo(() => items.filter((item) => item.status === "downloading"), [items]);
    const readyItems = useMemo(() => items.filter((item) => item.status === "completed"), [items]);
    const failedItems = useMemo(() => items.filter((item) => item.status === "failed"), [items]);

    const openOfflineItem = async (item: OfflineDownloadItem) => {
        if (!item.filePath || !isTauri()) return;
        const resolvedKind = inferOfflineDownloadKind(item);
        const playbackPath = resolvedKind === "hls"
            ? await invoke<string>("resolve_offline_playback_path", { path: item.filePath })
            : item.filePath;
        const localUrl = convertFileSrc(playbackPath);
        const params = new URLSearchParams({
            movieSlug: item.movieSlug,
            movieName: item.movieName,
            episodeName: item.episodeName,
            posterUrl: item.posterUrl || "",
        });
        if (resolvedKind === "hls") {
            params.set("m3u8Url", localUrl);
        } else {
            params.set("mediaUrl", localUrl);
        }
        navigate(`/player?${params.toString()}`);
    };

    const retryOfflineDownload = async (item: OfflineDownloadItem) => {
        const resolvedKind = inferOfflineDownloadKind(item);
        const params = new URLSearchParams({
            movieSlug: item.movieSlug,
            movieName: item.movieName,
            episodeName: item.episodeName,
            posterUrl: item.posterUrl || "",
            autoDownload: "true",
        });
        if (resolvedKind === "hls") {
            params.set("m3u8Url", item.sourceUrl);
        } else {
            params.set("mediaUrl", item.sourceUrl);
        }
        navigate(`/player?${params.toString()}`);
    };

    const deleteOfflineItem = async (item: OfflineDownloadItem) => {
        setBusyId(item.id);
        try {
            if (item.filePath && isTauri()) {
                await invoke("delete_offline_download", { path: item.filePath });
            }
            removeOfflineDownload(item.id);
        } finally {
            setBusyId("");
        }
    };

    const renderCard = (item: OfflineDownloadItem) => (
        <article key={item.id} className="cp-panel flex gap-3 p-3">
            <div className={`h-24 w-16 flex-shrink-0 overflow-hidden rounded-lg ${UI_CLASSNAMES.mediaFrame}`}>
                {item.posterUrl ? (
                    <img src={item.posterUrl} alt={item.movieName} className="h-full w-full object-cover" loading="lazy" />
                ) : (
                    <div className="flex h-full items-center justify-center text-[10px] text-slate-500">Không có ảnh</div>
                )}
            </div>
            <div className="min-w-0 flex-1">
                <h2 className="line-clamp-2 text-sm font-semibold text-white">{item.movieName}</h2>
                <p className="mt-1 text-xs text-slate-400">{item.episodeName}</p>

                {/* Progress bar cho downloading */}
                {item.status === "downloading" && typeof item.progressPercent === "number" && (
                    <div className="mt-2">
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-amber-200">{item.progressLabel}</span>
                            <span className="font-mono text-amber-300">{item.progressPercent}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                                className="h-full bg-gradient-to-r from-amber-500 to-amber-300 transition-all duration-300"
                                style={{ width: `${item.progressPercent}%` }}
                            />
                        </div>
                    </div>
                )}

                {item.status !== "downloading" && <p className="mt-1 text-xs text-amber-200">{item.progressLabel}</p>}

                {item.filePath && <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{item.filePath}</p>}
                {item.errorMessage && <p className="mt-1 text-[11px] text-rose-300">{item.errorMessage}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                    {item.status === "completed" && (
                        <button type="button" onClick={() => { openOfflineItem(item).catch(() => setBusyId("")); }} className="cp-btn cp-btn-primary text-xs">
                            Xem offline
                        </button>
                    )}
                    {item.status === "failed" && (
                        <button
                            type="button"
                            onClick={() => {
                                retryOfflineDownload(item).catch(() => {
                                    setBusyId("");
                                });
                            }}
                            className="cp-btn cp-btn-secondary text-xs"
                        >
                            Thử lại
                        </button>
                    )}
                    {item.status === "downloading" && (
                        <span className="text-xs text-amber-200">Đang tải... (không đóng app)</span>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            deleteOfflineItem(item).catch(() => {
                                setBusyId("");
                            });
                        }}
                        disabled={busyId === item.id}
                        className="cp-btn cp-btn-ghost text-xs"
                    >
                        {busyId === item.id ? "Đang xóa..." : "Xóa"}
                    </button>
                </div>
            </div>
        </article>
    );

    return (
        <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8">
            <div className={`cp-reveal p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
                <h1 className="cp-title-page">Phim đã tải</h1>
                <p className="cp-subtitle mt-1">Theo dõi tiến trình tải, xem offline và dọn dẹp file đã lưu trên thiết bị.</p>
            </div>

            {items.length === 0 ? (
                <div className="cp-panel p-5 text-center">
                    <p className="text-sm text-slate-300">Bạn chưa có phim nào được tải về.</p>
                    <Link to="/tim-kiem" className="cp-btn cp-btn-primary mt-3 inline-flex text-xs">
                        Đi tìm phim để tải
                    </Link>
                </div>
            ) : (
                <div className="grid gap-6 lg:grid-cols-3">
                    <section className="space-y-3 lg:col-span-1">
                        <h2 className="cp-title-section">Đang tải</h2>
                        {activeItems.length === 0 ? <p className="text-sm text-slate-400">Không có tác vụ tải đang chạy.</p> : activeItems.map(renderCard)}
                    </section>
                    <section className="space-y-3 lg:col-span-1">
                        <h2 className="cp-title-section">Sẵn sàng xem</h2>
                        {readyItems.length === 0 ? <p className="text-sm text-slate-400">Chưa có phim tải xong.</p> : readyItems.map(renderCard)}
                    </section>
                    <section className="space-y-3 lg:col-span-1">
                        <h2 className="cp-title-section">Cần xử lý</h2>
                        {failedItems.length === 0 ? (
                            <div className="cp-panel p-4 text-sm text-slate-400">
                                Không có lỗi tải xuống. Khu vực này sẽ dùng cho khôi phục tải, nhóm thư mục và tính năng quản lý nâng cao ở các bản sau.
                            </div>
                        ) : (
                            failedItems.map(renderCard)
                        )}
                    </section>
                </div>
            )}
        </section>
    );
}
