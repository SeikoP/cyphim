import { Link, useLocation } from "react-router-dom";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { createAndroidNavigationOrigin, getLocationHref, inferAndroidOriginKind } from "../lib/android-navigation";
import { hasTrackedNewEpisode } from "../runtime/content/episode-tracker";
import { decodeUnicode } from "../services/text";
import { getPosterUrl } from "../services/poster";
import { getMovieStatusMeta } from "../services/movie-status";
import { formatEpisodeLabel } from "../services/text";
import type { Movie } from "../types/movie";

interface MovieCardProps {
  movie: Movie;
  compact?: boolean;
  showNewEpisodeBadge?: boolean;
  glow?: boolean;
}

export function MovieCard({ movie, compact = false, showNewEpisodeBadge, glow = false }: MovieCardProps) {
  const location = useLocation();
  const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || "Không rõ tên");
  const poster = getPosterUrl(movie);
  const episode = movie.current_episode || movie.episode_current || "";
  const year = movie.year ? String(movie.year) : "";
  const statusMeta = getMovieStatusMeta(episode, movie.total_episodes);
  const showNewBadge = showNewEpisodeBadge ?? (!statusMeta.isCompleted && hasTrackedNewEpisode(movie.slug));
  const androidOrigin = createAndroidNavigationOrigin(
    inferAndroidOriginKind(location.pathname),
    getLocationHref(location)
  );

  return (
    <Link
      to={`/phim/${movie.slug}`}
      state={{ androidOrigin }}
      className={`group block transition-transform duration-200 ${compact ? "hover:-translate-y-0.5" : "hover:-translate-y-1"}`}
    >
      <article
      className={`${glow ? UI_CLASSNAMES.glowCard : ""} cp-editorial-card ${compact ? "p-2" : "p-2.5"}`}
    >
      {glow && (
        <>
          <div aria-hidden="true" className="cp-glow-blob cp-glow-blob--tr" />
          <div aria-hidden="true" className="cp-glow-blob cp-glow-blob--bl" />
        </>
      )}
      <div className={`${glow ? "cp-glow-ring cp-glow-ring--poster" : ""} relative w-full ${compact ? "aspect-[11/15]" : "aspect-[2/3]"}`}>
        <div className={`cp-movie-card-poster relative h-full w-full`}>
        {poster ? (
          <img
            src={poster}
            alt={title}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.05] group-hover:brightness-110"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-slate-600">Không có poster</div>
        )}
        {showNewBadge && (
          <span className={`absolute z-10 rounded-full px-2 py-1 text-[10px] font-bold text-white ${UI_CLASSNAMES.accentBadge} ${compact ? "right-2 top-2" : "right-3 top-3"}`}>
            Mới
          </span>
        )}
        <div className={`absolute inset-x-0 bottom-0 ${compact ? "h-20" : "h-28"} ${UI_CLASSNAMES.mediaOverlay}`} />
        <div className={`absolute flex items-end justify-between gap-2 ${compact ? "inset-x-2 bottom-2" : "inset-x-3 bottom-3"}`}>
          <span className={`rounded-full bg-black/30 font-semibold text-white/90 backdrop-blur-sm ${compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"}`}>
            {statusMeta.statusLabel}
          </span>
          {year && (
            <span className={`rounded-full bg-black/20 font-semibold text-white/75 backdrop-blur-sm ${compact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"}`}>
              {year}
            </span>
          )}
        </div>
        </div>
      </div>

      <div className={`px-1 pb-1 ${compact ? "mt-2.5" : "mt-3"}`}>
        <h3 className={`font-semibold leading-snug text-slate-100 group-hover:text-white ${compact ? "line-clamp-2 text-[0.83rem]" : "line-clamp-2 text-[0.94rem]"}`}>{title}</h3>
        {(episode || year) && (
          <p className={`truncate leading-relaxed text-slate-500 ${compact ? "mt-1 text-[0.69rem]" : "mt-1.5 text-[0.75rem]"}`}>
            {[episode ? formatEpisodeLabel(episode) : null, year].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className={`flex flex-wrap gap-1.5 ${compact ? "mt-2" : "mt-2.5"}`}>
          {statusMeta.totalEpisodesLabel && <span className="cp-chip border-white/10 bg-white/[0.03]">{statusMeta.totalEpisodesLabel}</span>}
          {!compact && movie.lang && <span className="cp-chip border-white/10 bg-white/[0.03]">{decodeUnicode(movie.lang)}</span>}
        </div>
      </div>
      </article>
    </Link>
  );
}
