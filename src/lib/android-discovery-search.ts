import type { CatalogListType, CatalogSortField, CatalogSortType } from "../types/phimapi";
import type { Movie } from "../types/movie";

const ANDROID_DISCOVERY_SEARCH_PAGE_SIZE = 24;

export interface AndroidDiscoverySearchFilters {
  listType: CatalogListType;
  sortField: CatalogSortField;
  sortType: CatalogSortType;
  year: string;
  category: string;
  country: string;
  page: number;
  actor?: string;
  ignoreBrowseFilters?: boolean;
}

export interface AndroidDiscoverySearchResult {
  items: Movie[];
  totalPages: number;
}

function hasTaxonomySlug(items: Movie["category"] | Movie["country"], slug: string): boolean {
  if (!slug) return true;
  return (items || []).some((item) => item.slug === slug);
}

function isSingleMovie(movie: Movie): boolean {
  const episodeCount = movie.total_episodes ?? 0;
  const currentEpisode = String(movie.current_episode || movie.episode_current || "").toLowerCase();
  return episodeCount === 1 || currentEpisode.includes("full");
}

function matchesListType(movie: Movie, listType: CatalogListType): boolean {
  if (listType === "phim-moi-cap-nhat") return true;
  if (movie.type === "hoathinh") return listType === "hoat-hinh";
  if (movie.type === "single") return listType === "phim-le";
  if (movie.type === "series") return listType === "phim-bo";
  if (movie.type === "tvshows") return listType === "tv-shows";
  if (listType === "hoat-hinh") return hasTaxonomySlug(movie.category, "hoat-hinh");
  if (listType === "phim-le") return isSingleMovie(movie);
  if (listType === "phim-bo") return !isSingleMovie(movie) && !hasTaxonomySlug(movie.category, "hoat-hinh");
  return true;
}

function compareMovies(left: Movie, right: Movie, sortField: CatalogSortField, sortType: CatalogSortType): number {
  const direction = sortType === "asc" ? 1 : -1;
  if (sortField === "year") {
    return ((left.year ?? 0) - (right.year ?? 0)) * direction;
  }
  return 0;
}

function normalizePersonName(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("vi");
}

function matchesActor(movie: Movie, actor: string): boolean {
  const expectedActor = normalizePersonName(actor);
  if (!expectedActor) return true;
  const castMembers = [
    ...(movie.actor || []),
    ...(Array.isArray(movie.casts) ? movie.casts : movie.casts ? [movie.casts] : []),
  ];
  return castMembers.some((person) => normalizePersonName(person) === expectedActor);
}

export function filterAndroidDiscoverySearchResults(
  movies: Movie[],
  filters: AndroidDiscoverySearchFilters
): AndroidDiscoverySearchResult {
  const source = filters.ignoreBrowseFilters
    ? movies
    : movies
        .filter((movie) => matchesListType(movie, filters.listType))
        .filter((movie) => !filters.year || String(movie.year || "") === filters.year)
        .filter((movie) => hasTaxonomySlug(movie.category, filters.category))
        .filter((movie) => hasTaxonomySlug(movie.country, filters.country));
  const filtered = source
    .filter((movie) => matchesActor(movie, filters.actor || ""))
    .sort((left, right) => compareMovies(left, right, filters.sortField, filters.sortType));

  const totalPages = Math.max(1, Math.ceil(filtered.length / ANDROID_DISCOVERY_SEARCH_PAGE_SIZE));
  const page = Math.max(1, Math.min(filters.page, totalPages));
  const start = (page - 1) * ANDROID_DISCOVERY_SEARCH_PAGE_SIZE;
  return {
    items: filtered.slice(start, start + ANDROID_DISCOVERY_SEARCH_PAGE_SIZE),
    totalPages,
  };
}
