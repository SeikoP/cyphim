import { Link } from "react-router-dom";
import { buildResumePlayerLink } from "../player-route";
import { formatEpisodeLabel } from "../../services/text";
import type { ContinueWatchingItem } from "../../services/library";

interface HistoryEpisodeCardProps {
  item: ContinueWatchingItem;
  progress: number | null;
  dateLabel: string;
  statusLabel: string;
  metadataLabel: string;
  onRemove: (item: ContinueWatchingItem) => void;
}

export function HistoryEpisodeCard({
  item,
  progress,
  dateLabel,
  statusLabel,
  metadataLabel,
  onRemove,
}: HistoryEpisodeCardProps) {
  return (
    <article className="group rounded-2xl border border-white/10 bg-white/[0.045] p-3.5 transition hover:border-white/20 hover:bg-white/[0.065]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to={buildResumePlayerLink(item)}
            className="line-clamp-1 text-sm font-semibold text-white transition hover:text-cinema-accent"
          >
            {formatEpisodeLabel(item.episodeName)}
          </Link>
          <p className="mt-1 text-[11px] text-slate-400">{dateLabel}</p>
        </div>
        <button
          type="button"
          onClick={() => onRemove(item)}
          className="shrink-0 rounded-full px-2 py-1 text-[11px] text-slate-500 transition hover:bg-white/10 hover:text-white"
        >
          Xóa
        </button>
      </div>
      <p className="mt-3 text-[11px] font-medium text-slate-300">{statusLabel}</p>
      {metadataLabel && <p className="mt-1 text-[11px] text-slate-500">{metadataLabel}</p>}
      <div className="cp-history-progress-track mt-3 h-1 w-full rounded-full">
        <div className="cp-history-progress-fill h-1 rounded-full" style={{ width: `${progress ?? 0}%` }} />
      </div>
    </article>
  );
}
