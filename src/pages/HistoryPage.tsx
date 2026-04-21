import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { decodeUnicode } from "../services/api";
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

  const load = () => {
    setItems(getContinueWatching());
  };

  useEffect(() => {
    load();
    return onLibraryUpdated(load);
  }, []);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Lịch sử xem</h1>
          <p className="mt-1 text-sm text-slate-300">Chạm vào một mục để tiếp tục xem đúng tập và vị trí bạn đã dừng.</p>
        </div>
        <span className="cp-kbd-chip">
          {items.length} mục
        </span>
      </div>

      {items.length === 0 && (
        <div className="cp-panel px-5 py-8 text-sm text-slate-300">
          Bạn chưa có lịch sử xem. Hãy mở một tập phim để bắt đầu lưu tiến trình.
        </div>
      )}

      {items.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const progress = item.duration > 0 ? Math.min(100, Math.max(0, (item.currentTime / item.duration) * 100)) : 0;

            return (
              <article key={`${item.movieSlug}-${item.episodeName}`} className="overflow-hidden rounded-2xl border border-white/10 bg-[#151b29] shadow-panel">
                <Link
                  to={`/player?embedUrl=${encodeURIComponent(item.embedUrl || "")}&movieSlug=${encodeURIComponent(item.movieSlug)}&episodeName=${encodeURIComponent(item.episodeName)}&episodeSlug=${encodeURIComponent(item.episodeSlug || "")}&movieName=${encodeURIComponent(item.movieName)}&posterUrl=${encodeURIComponent(item.posterUrl)}&resumeAt=${item.currentTime}`}
                  className="block transition hover:-translate-y-0.5"
                >
                  <div className="aspect-video bg-black">
                    {item.posterUrl ? (
                      <img src={item.posterUrl} alt={item.movieName} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-500">Không có ảnh</div>
                    )}
                  </div>
                  <div className="space-y-2 p-4">
                    <p className="line-clamp-2 text-sm font-semibold text-white">{decodeUnicode(item.movieName)}</p>
                    <p className="text-xs text-slate-300">Tập: {decodeUnicode(item.episodeName)}</p>
                    <p className="text-xs text-slate-400">Đã xem: {formatDate(item.updatedAt)}</p>
                    <div>
                      <div className="h-1.5 w-full rounded bg-white/10">
                        <div className="h-1.5 rounded bg-[#e50914]" style={{ width: `${progress}%` }} />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {formatTime(item.currentTime)} / {item.duration > 0 ? formatTime(item.duration) : "--:--"}
                      </p>
                    </div>
                  </div>
                </Link>
                <div className="border-t border-white/10 px-4 py-3">
                  <button
                    type="button"
                    aria-label={`Xóa ${item.movieName} – ${item.episodeName} khỏi lịch sử`}
                    onClick={() => removeContinueWatching(item.movieSlug, item.episodeName)}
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
    </section>
  );
}
