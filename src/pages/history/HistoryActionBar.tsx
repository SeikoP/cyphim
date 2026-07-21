import { Link } from "react-router-dom";
import { buildResumePlayerLink } from "../player-route";
import type { ContinueWatchingItem } from "../../services/library";

interface HistoryActionBarProps {
  latestItem: ContinueWatchingItem;
  movieSlug: string;
  completed: boolean;
  isAndroidCompact?: boolean;
  isExpanded?: boolean;
  onToggleDetails?: () => void;
  onRemoveMovie: () => void;
  className?: string;
}

function AndroidHistoryActions({ latestItem, isExpanded, onToggleDetails, onRemoveMovie }: HistoryActionBarProps) {
  const actionClass =
    "cp-btn min-h-[1.95rem] min-w-0 justify-center rounded-lg px-2 py-1 text-[11px] leading-tight";

  return (
    <div className="cp-history-movie-card__android-actions grid w-full grid-cols-3 gap-2">
      <Link to={buildResumePlayerLink(latestItem)} className={`${actionClass} cp-btn-primary`}>
        Xem tiếp
      </Link>
      <button
        type="button"
        aria-expanded={isExpanded}
        onClick={onToggleDetails}
        className={`${actionClass} cp-btn-ghost`}
      >
        Chi tiết
      </button>
      <button
        type="button"
        onClick={() => window.confirm("Xóa toàn bộ lịch sử xem của phim này?") && onRemoveMovie()}
        className={`${actionClass} cp-btn-ghost text-slate-300`}
      >
        Xóa
      </button>
    </div>
  );
}

export function HistoryActionBar(props: HistoryActionBarProps) {
  if (props.isAndroidCompact) return <AndroidHistoryActions {...props} />;

  const actionClass =
    "cp-btn min-h-[1.95rem] min-w-0 justify-center rounded-lg px-2 py-1 text-[11px] leading-tight";

  return (
    <div className={`grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:justify-end ${props.className ?? ""}`}>
      <Link to={buildResumePlayerLink(props.latestItem)} className={`${actionClass} cp-btn-primary`}>
        {props.completed ? "Xem lại" : "Xem tiếp"}
      </Link>
      <Link to={`/phim/${encodeURIComponent(props.movieSlug)}`} aria-label="Mở trang chi tiết phim" className={`${actionClass} cp-btn-ghost`}>
        Tập
      </Link>
      <button type="button" onClick={props.onRemoveMovie} className={`${actionClass} cp-btn-ghost text-slate-300`}>
        Xóa
      </button>
    </div>
  );
}
