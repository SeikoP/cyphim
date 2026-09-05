import type { TmdbMovie } from "./tmdb-ranking";
import { getMovieDetailByTmdb } from "./phimapi/detail";

function getTitle(movie: Pick<TmdbMovie, "title" | "name" | "original_title" | "original_name">): string {
  return movie.title || movie.name || movie.original_title || movie.original_name || "";
}

export async function resolveTmdbMovieHref(
  movie: Pick<TmdbMovie, "id" | "media_type" | "title" | "name" | "original_title" | "original_name">
): Promise<string> {
  const title = getTitle(movie);
  if (movie.id && (movie.media_type === "movie" || movie.media_type === "tv")) {
    const detail = await getMovieDetailByTmdb(movie.media_type, movie.id);
    if (detail?.movie.slug) return `/phim/${detail.movie.slug}`;
  }
  return `/tim-kiem?keyword=${encodeURIComponent(title)}`;
}
