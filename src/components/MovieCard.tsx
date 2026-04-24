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
      className="group block transition-transform duration-200 hover:-translate-y-1"
    >
      {/* Poster */}
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[#1b2130]">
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
          <span className={`absolute right-2 top-2 z-10 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white ${UI_CLASSNAMES.accentBadge}`}>
            Mới
          </span>
        )}
        <div className={`absolute inset-x-0 bottom-0 h-16 ${UI_CLASSNAMES.mediaOverlay}`} />
      </div>

      {/* Text — minimal, beneath poster */}
      <div className="mt-3 px-0.5">
        <h3 className="line-clamp-2 text-[0.825rem] font-semibold leading-snug text-slate-200 group-hover:text-white">{title}</h3>
        {(episode || year) && (
          <p className="mt-1.5 truncate text-[0.72rem] leading-relaxed text-slate-500">
            {[year, episode ? decodeUnicode(episode) : null].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-1">
          <span className="cp-chip">{statusMeta.statusLabel}</span>
          {statusMeta.totalEpisodesLabel && <span className="cp-chip">{statusMeta.totalEpisodesLabel}</span>}
        </div>
      </div>
    </Link>
  );
}
