import { Link } from "react-router-dom";
import { getSeriesDisplayTitle, groupMoviesBySeries } from "../../lib/series-grouping";
import type { AndroidNavigationOrigin } from "../../lib/android-navigation";
import type { Movie } from "../../types/movie";
import "../../features/android-design-system/android-screen.css";

interface AndroidSeasonSelectorProps {
  seasons: Movie[];
  currentSlug: string;
  androidOrigin?: AndroidNavigationOrigin | null;
}

function seasonLabel(movie: Movie, index: number): string {
  const season = movie.tmdb?.season;
  if (typeof season === "number" && Number.isFinite(season)) {
    return season === 0 ? "Đặc biệt" : `Mùa ${season}`;
  }
  return `Mùa ${index + 1}`;
}

export function AndroidSeasonSelector({
  seasons,
  currentSlug,
  androidOrigin,
}: AndroidSeasonSelectorProps) {
  const group = groupMoviesBySeries(seasons)[0];
  if (!group || !group.isSeries || group.seasons.length <= 1) return null;

  return (
    <section className="cp-android-screen-section" aria-label="Chọn mùa">
      <div className="cp-android-screen-heading">
        <h2 className="cp-android-screen-heading-text">{getSeriesDisplayTitle(group)}</h2>
        <span className="cp-android-screen-meta">{group.seasonCount} mùa</span>
      </div>

      <div className="cp-android-screen-ranges">
        {group.seasons.map((seasonMovie, index) => {
          const active = seasonMovie.slug === currentSlug;
          return (
            <Link
              key={seasonMovie.slug}
              to={`/phim/${seasonMovie.slug}`}
              state={{ ...(androidOrigin ? { androidOrigin } : {}), seriesSeasons: group.seasons }}
              aria-current={active ? "page" : undefined}
              className="cp-android-screen-range inline-flex items-center"
            >
              {seasonLabel(seasonMovie, index)}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
