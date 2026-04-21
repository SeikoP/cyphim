import { Link } from "react-router-dom";
import type { ContinueWatchingItem } from "../services/library";
import { decodeUnicode } from "../services/api";

interface ContinueCardProps {
  item: ContinueWatchingItem;
  extraEpisodes?: number;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ContinueCard({ item, extraEpisodes = 0 }: ContinueCardProps) {
  const progress = item.duration > 0 ? Math.min(100, Math.max(0, (item.currentTime / item.duration) * 100)) : 0;

  return (
    <Link
      to={`/player?embedUrl=${encodeURIComponent(item.embedUrl || "")}&movieSlug=${encodeURIComponent(item.movieSlug)}&episodeName=${encodeURIComponent(item.episodeName)}&episodeSlug=${encodeURIComponent(item.episodeSlug || "")}&movieName=${encodeURIComponent(item.movieName)}&posterUrl=${encodeURIComponent(item.posterUrl)}&resumeAt=${item.currentTime}`}
      className="group relative min-w-[220px] max-w-[220px] snap-start overflow-hidden rounded-2xl border border-white/10 bg-[#151b29] shadow-panel"
    >
      {extraEpisodes > 0 && (
        <>
          <div className="pointer-events-none absolute -right-2 top-2 h-[92%] w-full rounded-xl border border-white/5 bg-white/[0.04]" />
          <div className="pointer-events-none absolute -right-1 top-1 h-[96%] w-full rounded-xl border border-white/10 bg-white/[0.05]" />
          <span className="absolute right-2 top-2 z-10 rounded-full bg-[#e50914] px-2 py-0.5 text-[10px] font-semibold text-white">
            +{extraEpisodes} tập
          </span>
        </>
      )}

      <div className="aspect-video overflow-hidden bg-black">
        {item.posterUrl ? (
          <img src={item.posterUrl} alt={item.movieName} className="h-full w-full object-cover transition group-hover:scale-105" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">Không có ảnh</div>
        )}
      </div>

      <div className="space-y-2 p-3.5">
        <p className="line-clamp-2 text-sm font-semibold text-white">{decodeUnicode(item.movieName)}</p>
        <p className="text-xs text-slate-300">Tập: {decodeUnicode(item.episodeName)}</p>
        <div>
          <div className="h-1.5 w-full rounded bg-white/10">
            <div className="h-1.5 rounded bg-[#e50914]" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-slate-400">{formatTime(item.currentTime)} / {item.duration > 0 ? formatTime(item.duration) : "--:--"}</p>
        </div>
      </div>
    </Link>
  );
}
