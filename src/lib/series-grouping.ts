import type { Movie } from "../types/movie";

export interface MovieSeriesGroup {
  key: string;
  primary: Movie;
  movies: Movie[];
  seasons: Movie[];
  seasonCount: number;
  isSeries: boolean;
}

function movieIdentityKey(movie: Movie): string {
  const tmdbId = movie.tmdb?.id ? String(movie.tmdb.id) : "";
  if (movie.tmdb?.type === "tv" && tmdbId) return `series:tmdb:${tmdbId}`;
  return `movie:${movie.slug || movie._id || `${movie.name}-${movie.year ?? ""}`}`;
}

function seasonSortValue(movie: Movie): number {
  const season = movie.tmdb?.season;
  return typeof season === "number" && Number.isFinite(season) ? season : Number.MAX_SAFE_INTEGER;
}

export function groupMoviesBySeries(movies: Movie[]): MovieSeriesGroup[] {
  const order: string[] = [];
  const grouped = new Map<string, Movie[]>();

  movies.forEach((movie) => {
    const key = movieIdentityKey(movie);
    if (!grouped.has(key)) {
      grouped.set(key, []);
      order.push(key);
    }
    const items = grouped.get(key)!;
    const duplicate = items.some((item) =>
      item.slug === movie.slug
      || (
        item.tmdb?.season !== undefined
        && movie.tmdb?.season !== undefined
        && item.tmdb.season === movie.tmdb.season
      )
    );
    if (!duplicate) items.push(movie);
  });

  return order.flatMap((key) => {
    const moviesInGroup = grouped.get(key) ?? [];
    const primary = moviesInGroup[0];
    if (!primary) return [];

    const seasons = [...moviesInGroup].sort((a, b) => seasonSortValue(a) - seasonSortValue(b));
    const knownSeasons = new Set(
      seasons
        .map((movie) => movie.tmdb?.season)
        .filter((season): season is number => typeof season === "number" && Number.isFinite(season))
    );

    return [{
      key,
      primary,
      movies: moviesInGroup,
      seasons,
      seasonCount: knownSeasons.size > 0 ? knownSeasons.size : moviesInGroup.length,
      isSeries: key.startsWith("series:"),
    }];
  });
}

export function getSeriesDisplayTitle(group: MovieSeriesGroup): string {
  const title = group.primary.name || group.primary.origin_name || group.primary.original_name || group.primary.slug;
  if (!group.isSeries || group.seasonCount <= 1) return title;

  const stripped = title
    .replace(/\s*[-–—:]?\s*\(?\b(?:season|mùa|phần)\s*\d+\b\)?\s*$/iu, "")
    .replace(/\s*\(\s*(?:season|mùa|phần)\s*\d+\s*\)\s*$/iu, "")
    .trim();

  return stripped || title;
}
