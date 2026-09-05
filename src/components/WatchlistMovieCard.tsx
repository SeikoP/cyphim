import { MovieCard } from "./MovieCard";
import { decodeUnicode } from "../services/text";
import { getPosterUrl } from "../services/poster";
import { isContinueCompleted } from "../services/continue-progress";
import { getMovieStatusMeta } from "../services/movie-status";
import type { ContinueWatchingItem } from "../services/library";
import type { Movie, WatchlistItem } from "../types/movie";

type WatchlistCardViewMode = "grid" | "list";
type WatchlistCardWorkspaceMode = "browse" | "organize";

export interface WatchlistMovieCardInsight {
  item: WatchlistItem;
  continueItem: ContinueWatchingItem | null;
  watchedEpisodes: number;
  hasNewEpisode: boolean;
  latestEpisodeLabel: string;
  latestActivityLabel: string;
  ctaLabel: string;
  ctaHref: string;
}

interface WatchlistMovieCardProps {
  entry: WatchlistMovieCardInsight;
  movie: Movie;
  viewMode: WatchlistCardViewMode;
  workspaceMode: WatchlistCardWorkspaceMode;
  activeSelection: boolean;
  activeWatchlistName: string;
  resumeLabel: string;
  onToggleSelected: (movieSlug: string) => void;
  onMarkWatched: (movieSlug: string) => void;
  onSaveForLater: () => void;
  onRemove: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

export function WatchlistMovieCard({
  entry,
  movie,
  viewMode,
  workspaceMode,
  activeSelection,
  activeWatchlistName,
  resumeLabel,
  onToggleSelected,
  onMarkWatched,
  onSaveForLater,
  onRemove,
  onMoveUp,
  onMoveDown,
}: WatchlistMovieCardProps) {
  const poster = getPosterUrl(movie) || entry.item.poster_url || "https://placehold.co/320x480/111827/e5e7eb?text=CyPhim";
  const statusMeta = getMovieStatusMeta(entry.item.current_episode || entry.item.episode_current || "", movie.total_episodes);
  const isListView = viewMode === "list";
  const isBrowseCard = workspaceMode === "browse";
  const completedContinue = entry.continueItem ? isContinueCompleted(entry.continueItem) : false;

  if (isBrowseCard) {
    return <MovieCard movie={movie} />;
  }

  return (
    <article className={`cp-reveal overflow-hidden rounded-[1.3rem] border border-white/10 bg-white/[0.04] ${isListView ? "flex gap-4 bg-gradient-to-r from-white/[0.06] via-white/[0.04] to-transparent p-4" : "p-3"}`}>
      <div className={`${isListView ? "w-[140px] shrink-0" : ""}`}>
        <div className={`relative overflow-hidden rounded-[1rem] border border-white/10 bg-slate-900/80 ${isListView ? "aspect-[2/3]" : "aspect-[4/5]"}`}>
          <img
            src={poster}
            alt={decodeUnicode(entry.item.movie_name)}
            className="h-full w-full object-cover transition duration-300 hover:scale-[1.03]"
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
          <div className="absolute inset-x-2 bottom-2 flex items-end justify-between gap-2">
            <span className="rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur-sm">
              {statusMeta.statusLabel}
            </span>
            {entry.item.year ? (
              <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-semibold text-white/75 backdrop-blur-sm">
                {entry.item.year}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className={`flex flex-wrap items-start justify-between gap-2 ${isListView ? "md:gap-3" : ""}`}>
          <div className="min-w-0">
            <p className={`${isListView ? "text-base sm:text-lg" : "text-sm"} line-clamp-2 font-semibold text-white`}>
              {decodeUnicode(entry.item.movie_name)}
            </p>
            {entry.item.origin_name && (
              <p className={`text-slate-400 ${isListView ? "mt-1 text-sm" : "mt-1 text-xs"}`}>{decodeUnicode(entry.item.origin_name)}</p>
            )}
            {isListView ? (
              <p className="mt-2 text-sm text-slate-200">
                {entry.hasNewEpisode && entry.latestEpisodeLabel
                  ? `Có ${entry.latestEpisodeLabel} mới để bắt kịp.`
                  : entry.continueItem
                    ? completedContinue
                      ? "Tập gần nhất đã hoàn thành."
                      : `Đang xem dở, ${resumeLabel.toLowerCase()}.`
                    : "Đã lưu trong danh sách và sẵn sàng mở lại."}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {entry.hasNewEpisode && entry.latestEpisodeLabel && (
              <span className="cp-chip border-amber-400/30 bg-amber-500/10 text-amber-200">Tập mới: {entry.latestEpisodeLabel}</span>
            )}
            {workspaceMode === "organize" && (
              <button
                type="button"
                onClick={() => onToggleSelected(entry.item.movie_slug)}
                className={`cp-chip border ${activeSelection ? "border-cinema-accent/60 bg-cinema-accent/15 text-white" : "border-white/10"}`}
              >
                {activeSelection ? "Đã chọn" : "Chọn"}
              </button>
            )}
          </div>
        </div>

        <div className={`mt-3 flex flex-wrap gap-2 ${isListView ? "text-[12px]" : "text-xs"}`}>
          <span className="cp-chip">{entry.continueItem ? `Đã xem ${entry.watchedEpisodes} tập` : "Chưa có tiến trình"}</span>
          <span className="cp-chip">{resumeLabel}</span>
          <span className="cp-chip">Thêm vào {entry.latestActivityLabel}</span>
          {statusMeta.totalEpisodesLabel ? <span className="cp-chip">{statusMeta.totalEpisodesLabel}</span> : null}
          <span className={`cp-chip border-sky-400/25 bg-sky-500/10 text-sky-200 ${isListView ? "font-semibold" : ""}`}>
            {entry.item.note ? `Note: ${entry.item.note}` : activeWatchlistName}
          </span>
        </div>

        <div className={`mt-4 flex flex-wrap gap-2 ${isListView ? "items-center border-t border-white/10 pt-3" : ""}`}>
          <button
            type="button"
            onClick={() => onMarkWatched(entry.item.movie_slug)}
            className="cp-btn cp-btn-ghost text-xs"
          >
            Đã xem
          </button>
          <button
            type="button"
            onClick={onSaveForLater}
            className="cp-btn cp-btn-ghost text-xs"
          >
            Lưu xem sau
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="cp-btn cp-btn-ghost text-xs"
          >
            Bỏ khỏi danh sách
          </button>
          {workspaceMode === "organize" && onMoveUp && onMoveDown && (
            <>
              <button
                type="button"
                onClick={onMoveUp}
                className="cp-btn cp-btn-ghost text-xs"
              >
                ↑ Đưa lên
              </button>
              <button
                type="button"
                onClick={onMoveDown}
                className="cp-btn cp-btn-ghost text-xs"
              >
                ↓ Đưa xuống
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
