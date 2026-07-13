import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  appendAndroidOriginToSearchParams,
  createAndroidNavigationOrigin,
  getLocationHref,
  navigateBackWithFallback,
  useAndroidBackHandler,
} from "../lib/android-navigation";
import { mediaRuntime } from "../runtime";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import {
  canOpenOfflineItemExternally,
  getOfflineDownloads,
  inferOfflineDownloadKind,
  needsOfflineRemuxRedownload,
  onOfflineDownloadsUpdated,
  type OfflineDownloadItem,
} from "../services/offline-downloads";
import { inferOfflineSourceType } from "../services/offline-source";
import { formatEpisodeLabel } from "../services/text";

export function DownloadsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const runtimeStatus = useRuntimeStatus();
  const [items, setItems] = useState<OfflineDownloadItem[]>(getOfflineDownloads());
  const [busyId, setBusyId] = useState("");
  const isAndroid = runtimeStatus?.config.device === "android";
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  useAndroidBackHandler(Boolean(isAndroidCompact), () =>
    navigateBackWithFallback(navigate, "/tai-xuong", {
      currentHref: getLocationHref(location),
      returnUnhandledWhenFallbackMatchesCurrent: true,
    })
  );

  useEffect(() => {
    const sync = () => setItems(getOfflineDownloads());
    sync();
    return onOfflineDownloadsUpdated(sync);
  }, []);

  const activeItems = useMemo(() => items.filter((item) => item.status === "downloading"), [items]);
  const readyItems = useMemo(() => items.filter((item) => item.status === "completed"), [items]);
  const failedItems = useMemo(() => items.filter((item) => item.status === "failed"), [items]);

  const openOfflineItem = async (item: OfflineDownloadItem) => {
    const playable = await mediaRuntime.openOfflineItemById(item.id);
    const params = new URLSearchParams({
      movieSlug: item.movieSlug,
      movieName: item.movieName,
      episodeName: item.episodeName,
      posterUrl: item.posterUrl || "",
    });
    appendAndroidOriginToSearchParams(
      params,
      createAndroidNavigationOrigin("downloads", "/tai-xuong", item.movieSlug)
    );
    if (playable.streamKind === "hls") {
      params.set("m3u8Url", playable.streamUrl);
    } else if (playable.streamKind === "mpegts") {
      params.set("mpegtsUrl", playable.streamUrl);
    } else {
      params.set("mediaUrl", playable.streamUrl);
    }
    navigate(`/player?${params.toString()}`);
  };

  const openOfflineItemExternally = async (item: OfflineDownloadItem) => {
    await mediaRuntime.openOfflineItemExternallyById(item.id);
  };

  const retryOfflineDownload = async (item: OfflineDownloadItem) => {
    const resolvedKind = inferOfflineDownloadKind(item);

    setBusyId(item.id);
    try {
      await mediaRuntime.startOfflineDownload({
        mediaId: `${item.movieSlug}__${item.episodeName}`,
        movieSlug: item.movieSlug,
        movieName: item.movieName,
        episodeName: item.episodeName,
        posterUrl: item.posterUrl,
        sourceUrl: item.sourceUrl,
        sourceType: item.sourceType || inferOfflineSourceType(item.sourceUrl, resolvedKind),
        preferredKind: resolvedKind,
      });
    } finally {
      setBusyId("");
    }
  };

  const deleteOfflineItem = async (item: OfflineDownloadItem) => {
    setBusyId(item.id);
    try {
      await mediaRuntime.deleteOfflineItemById(item.id);
    } finally {
      setBusyId("");
    }
  };

  const renderCard = (item: OfflineDownloadItem) => {
    const sourceType = item.sourceType || inferOfflineSourceType(item.sourceUrl, inferOfflineDownloadKind(item));
    const storageFormatLabel = item.storageFormat === "hls-folder" ? "HLS folder fallback" : "File media";
    const containerLabel = item.containerFormat ? item.containerFormat.toUpperCase() : "";
    const failureMeta = [item.failureCode, item.failureStep].filter(Boolean).join(" / ");
    const needsRedownloadAsMedia = Boolean(isAndroid && needsOfflineRemuxRedownload(item));
    const canOpenCompletedItem = item.status === "completed" && !needsRedownloadAsMedia;
    const canOpenExternalItem = canOpenOfflineItemExternally(item);

    return (
      <article key={item.id} className={`cp-soft-row flex gap-3 ${isAndroidCompact ? "p-2.5" : ""}`}>
        <div className="cp-movie-card-poster h-28 w-20 flex-shrink-0">
          {item.posterUrl ? (
            <img src={item.posterUrl} alt={item.movieName} className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full items-center justify-center text-[10px] text-slate-500">Không có ảnh</div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-sm font-semibold text-white">{item.movieName}</h2>
          <p className="mt-1 text-xs text-slate-400">{formatEpisodeLabel(item.episodeName)}</p>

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
          {!isAndroidCompact && (
            <>
              <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500">
                <span>Nguồn: {sourceType}</span>
                {item.status === "completed" && <span>Dạng lưu: {storageFormatLabel}</span>}
                {containerLabel && <span>Định dạng: {containerLabel}</span>}
                {item.streamKind && <span>Stream: {item.streamKind}</span>}
              </div>

              {item.filePath && <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{item.filePath}</p>}
            </>
          )}
          {item.errorMessage && <p className="mt-1 text-[11px] text-rose-300">{item.errorMessage}</p>}
          {!isAndroidCompact && failureMeta && <p className="mt-1 text-[11px] text-rose-200">Lỗi: {failureMeta}</p>}
          {!isAndroidCompact && needsRedownloadAsMedia && (
            <p className="mt-1 text-[11px] text-amber-200">
              Bản tải cũ đang ở dạng HLS folder. Android Files/Gallery thường không mở được kiểu này. Hãy tải lại để remux ra file media.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {canOpenCompletedItem && (
              isAndroid ? (
                <button
                  type="button"
                  onClick={() => {
                    openOfflineItem(item).catch(() => {
                      setBusyId("");
                    });
                  }}
                  className="cp-btn cp-btn-primary text-xs"
                >
                  Mở
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => { openOfflineItem(item).catch(() => setBusyId("")); }} className="cp-btn cp-btn-primary text-xs">
                    Xem offline
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openOfflineItemExternally(item).catch(() => {
                        setBusyId("");
                      });
                    }}
                    className="cp-btn cp-btn-ghost text-xs"
                  >
                    Mở bằng ứng dụng khác
                  </button>
                </>
              )
            )}
            {isAndroid && canOpenExternalItem && (
              <button
                type="button"
                onClick={() => {
                  openOfflineItemExternally(item).catch(() => {
                    setBusyId("");
                  });
                }}
                className="cp-btn cp-btn-ghost text-xs"
              >
                Mở ngoài
              </button>
            )}
            {needsRedownloadAsMedia && (
              <button
                type="button"
                onClick={() => {
                  retryOfflineDownload(item).catch(() => {
                    setBusyId("");
                  });
                }}
                disabled={busyId === item.id}
                className="cp-btn cp-btn-secondary text-xs"
              >
                {busyId === item.id ? "Đang tải lại..." : "Tải lại"}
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
                disabled={busyId === item.id}
                className="cp-btn cp-btn-secondary text-xs"
              >
                {busyId === item.id ? "Đang thử lại..." : "Thử lại"}
              </button>
            )}
            {item.status === "downloading" && (
              <span className="text-xs text-amber-200">{isAndroid ? "Đang tải... tránh để hệ thống dừng app." : "Đang tải... (không đóng app)"}</span>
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
          {isAndroidCompact && (failureMeta || needsRedownloadAsMedia || item.filePath) && (
            <details className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
              <summary className="cursor-pointer list-none text-[11px] font-medium text-slate-400">Chi tiết kỹ thuật</summary>
              <div className="mt-2 space-y-1 text-[11px] text-slate-500">
                <p>Nguồn: {sourceType}</p>
                {item.status === "completed" && <p>Dạng lưu: {storageFormatLabel}</p>}
                {containerLabel && <p>Định dạng: {containerLabel}</p>}
                {item.streamKind && <p>Stream: {item.streamKind}</p>}
                {item.filePath && <p className="break-all">{item.filePath}</p>}
                {failureMeta && <p>Lỗi: {failureMeta}</p>}
                {needsRedownloadAsMedia && <p>Bản tải cũ cần tải lại để remux.</p>}
              </div>
            </details>
          )}
        </div>
      </article>
    );
  };

    return (
        <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8">
            <div className="cp-detail-section cp-reveal p-5 sm:p-6">
                <h1 className="cp-title-page">Phim đã tải</h1>
                <p className="cp-subtitle mt-1">{isAndroidCompact ? "Quản lý các phim đang tải, đã tải xong hoặc cần thử lại." : isAndroid ? "Theo dõi tiến trình tải m3u8, remux và quản lý file media đã lưu về máy." : "Theo dõi tiến trình tải, xem offline và dọn dẹp file đã lưu trên thiết bị."}</p>
                <div className="cp-stat-grid mt-5">
                  <article className="cp-stat-card">
                    <p className="cp-stat-label">Đang tải</p>
                    <p className="cp-stat-value">{activeItems.length}</p>
                  </article>
                  <article className="cp-stat-card">
                    <p className="cp-stat-label">Hoàn tất</p>
                    <p className="cp-stat-value">{readyItems.length}</p>
                  </article>
                  <article className="cp-stat-card">
                    <p className="cp-stat-label">Lỗi</p>
                    <p className="cp-stat-value">{failedItems.length}</p>
                  </article>
                </div>
            </div>

            {items.length === 0 ? (
                <div className="cp-detail-section p-6 text-center">
                    <p className="text-sm text-slate-300">Bạn chưa có phim nào được tải về.</p>
                    <Link to="/tim-kiem" className="cp-btn cp-btn-primary mt-3 inline-flex text-xs">
                        Đi tìm phim để tải
                    </Link>
                </div>
            ) : (
            <div className={`grid gap-6 ${isAndroidCompact ? "lg:grid-cols-1" : "lg:grid-cols-3"}`}>
                    <section className="space-y-3 lg:col-span-1">
                        <h2 className="cp-title-section">Đang tải</h2>
                        {activeItems.length === 0 ? <div className="cp-control-slab text-sm text-slate-400">Không có tác vụ tải đang chạy.</div> : <div className="cp-soft-list">{activeItems.map(renderCard)}</div>}
                    </section>
                    <section className="space-y-3 lg:col-span-1">
                        <h2 className="cp-title-section">Sẵn sàng mở</h2>
                        {readyItems.length === 0 ? <div className="cp-control-slab text-sm text-slate-400">Chưa có phim tải xong.</div> : <div className="cp-soft-list">{readyItems.map(renderCard)}</div>}
                    </section>
                    <section className="space-y-3 lg:col-span-1">
                        <h2 className="cp-title-section">Cần xử lý</h2>
                        {failedItems.length === 0 ? (
                            <div className="cp-control-slab text-sm text-slate-400">
                                Không có lỗi tải xuống. Khu vực này sẽ dùng cho khôi phục tải, nhóm thư mục và tính năng quản lý nâng cao ở các bản sau.
                            </div>
                        ) : (
                            <div className="cp-soft-list">{failedItems.map(renderCard)}</div>
                        )}
                    </section>
                </div>
            )}
        </section>
    );
}
