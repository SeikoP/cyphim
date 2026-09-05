import type { Movie } from "../types/movie";
import { requestTmdb as tmdbRequest } from "./tmdb-client";
export { getMovieGallery } from "./movie-gallery";
export type { MovieGallery, MovieGalleryImage } from "./movie-gallery";

export { decodeUnicode } from "./text";

export function getPosterUrl(movie: Movie): string {
  return movie.poster_url || movie.thumb_url || "";
}

export interface TmdbMovie {
  id: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  vote_average: number;
  vote_count: number;
  media_type: "movie" | "tv";
  popularity: number;
  release_date?: string;
  first_air_date?: string;
}

export class TmdbPartialRankingError extends Error {
  partialResults: TmdbMovie[];
  failedMediaTypes: Array<"movie" | "tv">;

  constructor(partialResults: TmdbMovie[], failedMediaTypes: Array<"movie" | "tv">) {
    super("Dữ liệu bảng xếp hạng chưa đầy đủ.");
    this.name = "TmdbPartialRankingError";
    this.partialResults = partialResults;
    this.failedMediaTypes = failedMediaTypes;
  }
}

export type TmdbMediaType = "all" | "movie" | "tv";
export type TmdbTimeWindow = "day" | "week";
export type TmdbRankingSort = "popularity.desc" | "vote_average.desc" | "release_date.desc" | "vote_count.desc";
export type TmdbRatingThreshold = 0 | 6 | 7 | 8;
export type TmdbVoteCountThreshold = 0 | 100 | 500 | 1000;

export interface TmdbGenreOption {
  id: string;
  label: string;
  movieId?: number;
  tvId?: number;
}

export interface TmdbRankingFilters {
  mediaType?: TmdbMediaType;
  timeWindow?: TmdbTimeWindow;
  region?: string;
  year?: number;
  sortBy?: TmdbRankingSort;
  genreId?: string;
  rating?: TmdbRatingThreshold;
  voteCount?: TmdbVoteCountThreshold;
}

export interface TmdbRegion {
  code: string; // ISO 3166-1 alpha-2, hoặc "" cho toàn cầu
  label: string;
}

export const TMDB_REGIONS: TmdbRegion[] = [
  { code: "", label: "Toàn cầu" },
  { code: "VN", label: "Việt Nam" },
  { code: "US", label: "Mỹ" },
  { code: "KR", label: "Hàn Quốc" },
  { code: "CN", label: "Trung Quốc" },
  { code: "JP", label: "Nhật Bản" },
  { code: "TH", label: "Thái Lan" },
  { code: "GB", label: "Anh" },
  { code: "FR", label: "Pháp" },
  { code: "IN", label: "Ấn Độ" },
];

export const TMDB_GENRES: TmdbGenreOption[] = [
  { id: "", label: "Tất cả" },
  { id: "action", label: "Hành động", movieId: 28, tvId: 10759 },
  { id: "adventure", label: "Phiêu lưu", movieId: 12, tvId: 10759 },
  { id: "animation", label: "Hoạt hình", movieId: 16, tvId: 16 },
  { id: "comedy", label: "Hài", movieId: 35, tvId: 35 },
  { id: "crime", label: "Hình sự", movieId: 80, tvId: 80 },
  { id: "documentary", label: "Tài liệu", movieId: 99, tvId: 99 },
  { id: "drama", label: "Chính kịch", movieId: 18, tvId: 18 },
  { id: "family", label: "Gia đình", movieId: 10751, tvId: 10751 },
  { id: "horror", label: "Kinh dị", movieId: 27 },
  { id: "romance", label: "Lãng mạn", movieId: 10749, tvId: 10749 },
  { id: "sci-fi-fantasy", label: "Sci-Fi/Fantasy", movieId: 878, tvId: 10765 },
  { id: "thriller", label: "Thriller", movieId: 53 },
];

// Năm từ hiện tại về 2000
export const TMDB_YEARS: number[] = Array.from(
  { length: new Date().getFullYear() - 1999 },
  (_, i) => new Date().getFullYear() - i
);

const DEFAULT_TMDB_RANKING_FILTERS: Required<TmdbRankingFilters> = {
  mediaType: "all",
  timeWindow: "week",
  region: "",
  year: 0,
  sortBy: "popularity.desc",
  genreId: "",
  rating: 0,
  voteCount: 0,
};

function getTmdbGenre(genreId: string): TmdbGenreOption | undefined {
  return TMDB_GENRES.find((genre) => genre.id === genreId);
}

function usesTmdbDiscover(filters: Required<TmdbRankingFilters>): boolean {
  return Boolean(
    filters.region ||
    filters.year ||
    filters.genreId ||
    filters.rating ||
    filters.voteCount ||
    filters.sortBy !== "popularity.desc"
  );
}

function sortMergedTmdbRanking(items: TmdbMovie[], sortBy: TmdbRankingSort): TmdbMovie[] {
  const getDate = (item: TmdbMovie) => new Date(item.release_date || item.first_air_date || "0000-01-01").getTime();
  const next = [...items];
  if (sortBy === "vote_average.desc") return next.sort((a, b) => b.vote_average - a.vote_average || b.vote_count - a.vote_count);
  if (sortBy === "release_date.desc") return next.sort((a, b) => getDate(b) - getDate(a));
  if (sortBy === "vote_count.desc") return next.sort((a, b) => b.vote_count - a.vote_count);
  return next.sort((a, b) => b.popularity - a.popularity);
}

export async function getTmdbTrending(
  mediaType: TmdbMediaType = "all",
  timeWindow: TmdbTimeWindow = "week",
  region = "",
  year = 0
): Promise<TmdbMovie[]> {
  // Khi có lọc quốc gia hoặc năm: dùng /discover
  if (region || year) {
    return await getTmdbByDiscover({
      ...DEFAULT_TMDB_RANKING_FILTERS,
      mediaType,
      timeWindow,
      region,
      year,
    });
  }

  const data = await tmdbRequest<{ results: TmdbMovie[] }>(
    `/trending/${mediaType}/${timeWindow}?language=vi-VN`
  );
  return data.results ?? [];
}

export async function getTmdbRanking(filters: TmdbRankingFilters = {}): Promise<TmdbMovie[]> {
  const normalized: Required<TmdbRankingFilters> = {
    ...DEFAULT_TMDB_RANKING_FILTERS,
    ...filters,
  };

  if (!usesTmdbDiscover(normalized)) {
    return await getTmdbTrending(normalized.mediaType, normalized.timeWindow);
  }

  return await getTmdbByDiscover(normalized);
}

/**
 * Dùng TMDB /discover để lọc phim theo quốc gia và/hoặc năm.
 * Khi mediaType="all" thì gọi cả movie lẫn tv rồi ghép lại, sắp xếp theo popularity.
 */
async function getTmdbByDiscover(filters: Required<TmdbRankingFilters>): Promise<TmdbMovie[]> {
  const { mediaType, region, year, sortBy, genreId, rating } = filters;
  const voteCount = sortBy === "vote_average.desc" && filters.voteCount === 0 ? 100 : filters.voteCount;
  const params = new URLSearchParams({
    language: "vi-VN",
    sort_by: sortBy === "release_date.desc" ? "popularity.desc" : sortBy,
    page: "1",
  });
  const genre = getTmdbGenre(genreId);

  if (region) params.append("with_origin_country", region);
  if (rating) params.append("vote_average.gte", String(rating));
  if (voteCount) params.append("vote_count.gte", String(voteCount));

  if (year) {
    if (mediaType === "movie" || mediaType === "all") params.append("primary_release_year", String(year));
    if (mediaType === "tv" || mediaType === "all") params.append("first_air_date_year", String(year));
  }

  const buildEndpointParams = (kind: "movie" | "tv") => {
    const next = new URLSearchParams(params);
    const mappedGenreId = kind === "movie" ? genre?.movieId : genre?.tvId;
    if (genreId && !mappedGenreId) return null;
    if (mappedGenreId) next.set("with_genres", String(mappedGenreId));
    if (sortBy === "release_date.desc") {
      next.set("sort_by", kind === "movie" ? "primary_release_date.desc" : "first_air_date.desc");
    }
    if (year) {
      if (kind === "movie") {
        next.set("primary_release_year", String(year));
        next.delete("first_air_date_year");
      } else {
        next.set("first_air_date_year", String(year));
        next.delete("primary_release_year");
      }
    }
    return next;
  };

  if (mediaType === "movie") {
    const movieParams = buildEndpointParams("movie");
    if (!movieParams) return [];
    const data = await tmdbRequest<{ results: Array<Omit<TmdbMovie, "media_type">> }>(
      `/discover/movie?${movieParams.toString()}`
    );
    return (data.results ?? []).map((m) => ({ ...m, media_type: "movie" as const }));
  }

  if (mediaType === "tv") {
    const tvParams = buildEndpointParams("tv");
    if (!tvParams) return [];
    const data = await tmdbRequest<{ results: Array<Omit<TmdbMovie, "media_type">> }>(
      `/discover/tv?${tvParams.toString()}`
    );
    return (data.results ?? []).map((m) => ({ ...m, media_type: "tv" as const }));
  }

  // mediaType === "all": gọi song song cả hai
  const movieParams = buildEndpointParams("movie");
  const tvParams = buildEndpointParams("tv");

  const [moviesRes, tvRes] = await Promise.allSettled([
    movieParams
      ? tmdbRequest<{ results: Array<Omit<TmdbMovie, "media_type">> }>(`/discover/movie?${movieParams.toString()}`)
      : Promise.resolve({ results: [] }),
    tvParams
      ? tmdbRequest<{ results: Array<Omit<TmdbMovie, "media_type">> }>(`/discover/tv?${tvParams.toString()}`)
      : Promise.resolve({ results: [] }),
  ]);

  const movies = moviesRes.status === "fulfilled"
    ? (moviesRes.value.results ?? []).map((m) => ({ ...m, media_type: "movie" as const }))
    : [];
  const tvShows = tvRes.status === "fulfilled"
    ? (tvRes.value.results ?? []).map((m) => ({ ...m, media_type: "tv" as const }))
    : [];
  if (moviesRes.status === "rejected" && tvRes.status === "rejected") {
    throw moviesRes.reason instanceof Error ? moviesRes.reason : tvRes.reason;
  }

  const merged = sortMergedTmdbRanking([...movies, ...tvShows], sortBy);
  const failedMediaTypes: Array<"movie" | "tv"> = [];
  if (moviesRes.status === "rejected") failedMediaTypes.push("movie");
  if (tvRes.status === "rejected") failedMediaTypes.push("tv");
  if (failedMediaTypes.length > 0) {
    throw new TmdbPartialRankingError(merged, failedMediaTypes);
  }

  return merged;
}

export function getTmdbPosterUrl(posterPath: string | null, size: "w300" | "w500" | "original" = "w300"): string {
  if (!posterPath) return "";
  if (posterPath.startsWith("http://") || posterPath.startsWith("https://")) return posterPath;
  return `https://image.tmdb.org/t/p/${size}${posterPath}`;
}

export function getTmdbTitle(movie: TmdbMovie): string {
  return movie.title || movie.name || movie.original_title || movie.original_name || "Không có tên";
}
