import { Link } from "react-router-dom";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { decodeUnicode } from "../services/api";
import { formatEpisodeLabel } from "../services/text";
import type { ContinueWatchingItem } from "../services/library";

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

function formatTimeAgo(timestamp: number): string {
  const now = Date.now();
  const diff = Math.floor((now - timestamp) / 1000); // seconds

  if (diff < 60) return "Vừa xem";
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`;
  if (diff < 604800) return `${Math.floor(diff / 86400)} ngày trước`;
  return `${Math.floor(diff / 604800)} tuần trước`;
}

export function ContinueCard({ item, extraEpisodes = 0 }: ContinueCardProps) {
  const progress = item.duration > 0 ? Math.min(100, Math.max(0, (item.currentTime / item.duration) * 100)) : 0;
  const timeAgo = item.updatedAt ? formatTimeAgo(item.updatedAt) : "";

  return (
    <Link
      to={`/player?movieSlug=${encodeURIComponent(item.movieSlug)}&episodeName=${encodeURIComponent(item.episodeName)}&episodeSlug=${encodeURIComponent(item.episodeSlug || "")}&movieName=${encodeURIComponent(item.movieName)}&posterUrl=${encodeURIComponent(item.posterUrl)}&resumeAt=${item.resumeTime ?? item.currentTime}`}
      className={`group relative min-w-[220px] max-w-[220px] snap-start overflow-hidden rounded-2xl ${UI_CLASSNAMES.card}`}
    >
      {extraEpisodes > 0 && (
        <>
          <div className="pointer-events-none absolute -right-2 top-2 h-[92%] w-full rounded-xl border border-white/5 bg-white/[0.04]" />
          <div className="pointer-events-none absolute -right-1 top-1 h-[96%] w-full rounded-xl border border-white/10 bg-white/[0.05]" />
          <span className={`absolute right-2 top-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white ${UI_CLASSNAMES.accentBadge}`}>
            +{extraEpisodes} tập
          </span>
        </>
      )}

      <div className={`aspect-video overflow-hidden ${UI_CLASSNAMES.mediaFrame}`}>
        {item.posterUrl ? (
          <img src={item.posterUrl} alt={item.movieName} className="h-full w-full object-cover transition group-hover:scale-105" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">Không có ảnh</div>
        )}

        {/* Progress overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />

        {/* Play icon overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-cinema-accent/90 backdrop-blur-sm">
            <svg className="h-6 w-6 translate-x-0.5 text-white" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        </div>
      </div>

      <div className="space-y-2 p-3.5">
        <p className="line-clamp-2 text-sm font-semibold text-white">{decodeUnicode(item.movieName)}</p>

        <div className="flex items-center gap-2 text-xs">
          <span className="rounded bg-cinema-accent/20 px-2 py-0.5 font-medium text-cinema-accent">
            {formatEpisodeLabel(item.episodeName)}
          </span>
          {timeAgo && (
            <span className="text-slate-400">• {timeAgo}</span>
          )}
        </div>

        {item.deviceName && (
          <p className="text-[11px] text-slate-400">
            Từ {item.deviceName}
            {item.qualityWatched && item.qualityWatched !== "auto" && ` • ${item.qualityWatched}`}
          </p>
        )}

        <div>
          <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
            <span>{formatTime(item.currentTime)}</span>
            <span>{item.duration > 0 ? formatTime(item.duration) : "--:--"}</span>
          </div>
          <div className={`h-1.5 w-full rounded ${UI_CLASSNAMES.progressTrack}`}>
            <div className={`h-1.5 rounded ${UI_CLASSNAMES.progressFill}`} style={{ width: `${progress}%` }} />
          </div>
          {progress > 0 && (
            <p className="mt-1 text-[11px] text-slate-400">
              {progress >= 95 ? "Đã xem xong" : `Đã xem ${Math.floor(progress)}%`}
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}
