import { Link } from "react-router-dom";
import { buildResumePlayerLink } from "../player-route";
import type { ContinueWatchingItem } from "../../services/library";

interface HistoryActionBarProps {
  latestItem: ContinueWatchingItem;
  movieSlug: string;
  completed: boolean;
  onRemoveMovie: () => void;
  className?: string;
}

export function HistoryActionBar({ latestItem, movieSlug, completed, onRemoveMovie, className = "" }: HistoryActionBarProps) {
  const actionClass =
    "cp-btn min-h-[1.95rem] min-w-0 justify-center rounded-lg px-2 py-1 text-[11px] leading-tight";

  return (
    <div className={`grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-wrap sm:justify-end ${className}`}>
      <Link
        to={buildResumePlayerLink(latestItem)}
        className={`${actionClass} cp-btn-primary`}
      >
        {completed ? "Xem lại" : "Xem tiếp"}
      </Link>
      <Link
        to={`/phim/${encodeURIComponent(movieSlug)}`}
        aria-label="Mở trang chi tiết phim"
        className={`${actionClass} cp-btn-ghost`}
      >
        Tập
      </Link>
      <button
        type="button"
        onClick={onRemoveMovie}
        className={`${actionClass} cp-btn-ghost text-slate-300`}
      >
        Xóa
      </button>
    </div>
  );
}
