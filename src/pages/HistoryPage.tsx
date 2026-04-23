import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { decodeUnicode } from "../services/api";
import { cloudRemoveWatchHistory } from "../services/cloud";
import { getContinueWatching, onLibraryUpdated, removeContinueWatching, type ContinueWatchingItem } from "../services/library";

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatDate(timestamp: number): string {
  if (!timestamp) return "Vừa xong";
  return new Date(timestamp).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function HistoryPage() {
  const [items, setItems] = useState<ContinueWatchingItem[]>([]);

  const onRemoveHistory = (movieSlug: string, episodeName: string) => {
    removeContinueWatching(movieSlug, episodeName);
    cloudRemoveWatchHistory(movieSlug, episodeName).catch(() => {
      // Không chặn UX nếu cloud lỗi.
    });
  };

  const load = () => {
    setItems(getContinueWatching());
  };

  useEffect(() => {
    load();
    return onLibraryUpdated(load);
  }, []);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className={`cp-reveal mb-6 p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="cp-title-page">Lịch sử xem</h1>
            <p className="cp-subtitle mt-1">Chạm vào một mục để tiếp tục xem đúng tập và vị trí bạn đã dừng.</p>
          </div>
          <span className="cp-chip">
            {items.length} mục
          </span>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          {items.length === 0 && (
            <div className="cp-panel cp-reveal flex flex-col items-center gap-3 px-5 py-14 text-center" style={{ animationDelay: "80ms" }}>
              <span className="text-4xl" aria-hidden="true">📭</span>
              <p className="text-sm font-semibold text-white">Chưa có lịch sử xem</p>
              <p className="cp-subtitle max-w-xs">Hãy mở một tập phim để bắt đầu lưu tiến trình tự động.</p>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item, index) => {
              const progress = item.duration > 0 ? Math.min(100, Math.max(0, (item.currentTime / item.duration) * 100)) : 0;

              return (
                <article key={`${item.movieSlug}-${item.episodeName}`} className="cp-panel cp-reveal overflow-hidden" style={{ animationDelay: `${70 + index * 55}ms` }}>
                  <Link
                    to={`/player?embedUrl=${encodeURIComponent(item.embedUrl || "")}&m3u8Url=${encodeURIComponent(item.m3u8Url || "")}&movieSlug=${encodeURIComponent(item.movieSlug)}&episodeName=${encodeURIComponent(item.episodeName)}&episodeSlug=${encodeURIComponent(item.episodeSlug || "")}&movieName=${encodeURIComponent(item.movieName)}&posterUrl=${encodeURIComponent(item.posterUrl)}&resumeAt=${item.currentTime}`}
                    className="block transition hover:-translate-y-0.5"
                  >
                    <div className={`aspect-video ${UI_CLASSNAMES.mediaFrame}`}>
                      {item.posterUrl ? (
                        <img src={item.posterUrl} alt={item.movieName} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-slate-500">Không có ảnh</div>
                      )}
                    </div>
                    <div className="space-y-2 p-4">
                      <p className="line-clamp-2 text-sm font-semibold text-white">{decodeUnicode(item.movieName)}</p>

                      <div className="flex items-center gap-2">
                        <span className="rounded bg-cinema-accent/20 px-2 py-0.5 text-xs font-medium text-cinema-accent">
                          {decodeUnicode(item.episodeName)}
                        </span>
                        {progress >= 95 && (
                          <span className="rounded bg-green-500/20 px-2 py-0.5 text-xs font-medium text-green-400">
                            ✓ Đã xem xong
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-400">
                        {formatDate(item.updatedAt)}
                        {item.deviceName && ` • Từ ${item.deviceName}`}
                      </p>

                      <div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                          <span>{formatTime(item.currentTime)}</span>
                          <span className="font-medium">{Math.floor(progress)}%</span>
                          <span>{item.duration > 0 ? formatTime(item.duration) : "--:--"}</span>
                        </div>
                        <div className={`h-1.5 w-full rounded ${UI_CLASSNAMES.progressTrack}`}>
                          <div className={`h-1.5 rounded ${UI_CLASSNAMES.progressFill}`} style={{ width: `${progress}%` }} />
                        </div>
                      </div>

                      {(item.qualityWatched && item.qualityWatched !== "auto") && (
                        <p className="text-[11px] text-slate-500">
                          Chất lượng: {item.qualityWatched}
                        </p>
                      )}
                    </div>
                  </Link>
                  <div className="border-t border-[var(--cp-border)] px-4 py-3">
                    <button
                      type="button"
                      aria-label={`Xóa ${item.movieName} – ${item.episodeName} khỏi lịch sử`}
                      onClick={() => onRemoveHistory(item.movieSlug, item.episodeName)}
                      className="cp-btn cp-btn-ghost text-xs"
                    >
                      Xóa khỏi lịch sử
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
