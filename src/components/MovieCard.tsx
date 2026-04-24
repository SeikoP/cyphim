import { Link } from "react-router-dom";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { hasTrackedNewEpisode, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { decodeUnicode, getPosterUrl } from "../services/api";
import { getMovieStatusMeta } from "../services/movie-status";
import type { Movie } from "../types/movie";

interface MovieCardProps {
  movie: Movie;
}

export function MovieCard({ movie }: MovieCardProps) {
  useEpisodeTrackerSnapshot();
  const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || "Không rõ tên");
  const poster = getPosterUrl(movie);
  const episode = movie.current_episode || movie.episode_current || "";
  const year = movie.year ? String(movie.year) : "";
  const showNewBadge = hasTrackedNewEpisode(movie.slug, decodeUnicode(episode));
  const statusMeta = getMovieStatusMeta(episode, movie.total_episodes);

  return (
    <Link
      to={`/phim/${movie.slug}`}
      className="group block transition-transform duration-200 hover:-translate-y-1.5"
    >
      <article className="cp-editorial-card p-3">
      <div className="cp-movie-card-poster relative aspect-[2/3] w-full">
        {poster ? (
          <img
            src={poster}
            alt={title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.05] group-hover:brightness-110"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-600">Không có poster</div>
        )}
        {showNewBadge && (
          <span className={`absolute right-3 top-3 z-10 rounded-full px-2 py-1 text-[10px] font-bold text-white ${UI_CLASSNAMES.accentBadge}`}>
            Mới
          </span>
        )}
        <div className={`absolute inset-x-0 bottom-0 h-24 ${UI_CLASSNAMES.mediaOverlay}`} />
        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
          <span className="rounded-full bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-sm">
            {statusMeta.statusLabel}
          </span>
          {year && (
            <span className="rounded-full bg-black/30 px-2.5 py-1 text-[11px] font-semibold text-white/75 backdrop-blur-sm">
              {year}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 px-1">
        <h3 className="line-clamp-2 text-[0.94rem] font-semibold leading-snug text-slate-100 group-hover:text-white">{title}</h3>
        {(episode || year) && (
          <p className="mt-2 truncate text-[0.75rem] leading-relaxed text-slate-400">
            {[episode ? decodeUnicode(episode) : null, year].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {statusMeta.totalEpisodesLabel && <span className="cp-chip">{statusMeta.totalEpisodesLabel}</span>}
          {movie.lang && <span className="cp-chip">{decodeUnicode(movie.lang)}</span>}
        </div>
      </div>
      </article>
    </Link>
  );
}
