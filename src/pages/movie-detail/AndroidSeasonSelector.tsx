import { Link } from "react-router-dom";
import { getSeriesDisplayTitle, groupMoviesBySeries } from "../../lib/series-grouping";
import type { AndroidNavigationOrigin } from "../../lib/android-navigation";
import type { Movie } from "../../types/movie";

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
    <section className="cp-detail-section cp-android-season-selector p-4" aria-label="Chọn mùa">
      <div className="cp-android-season-selector__head">
        <div>
          <p className="cp-eyebrow">Series</p>
          <h2 className="cp-title-section">{getSeriesDisplayTitle(group)}</h2>
        </div>
        <span className="cp-android-badge">{group.seasonCount} mùa</span>
      </div>

      <div className="cp-android-chip-row cp-android-season-selector__row">
        {group.seasons.map((seasonMovie, index) => {
          const active = seasonMovie.slug === currentSlug;
          return (
            <Link
              key={seasonMovie.slug}
              to={`/phim/${seasonMovie.slug}`}
              state={{ ...(androidOrigin ? { androidOrigin } : {}), seriesSeasons: group.seasons }}
              aria-current={active ? "page" : undefined}
              className={`cp-android-chip cp-android-season-selector__chip${active ? " cp-chip-active" : ""}`}
            >
              <span className="cp-android-control-label">{seasonLabel(seasonMovie, index)}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
