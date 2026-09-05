import type { Movie } from "../types/movie";

export function getPosterUrl(movie: Movie): string {
  return movie.poster_url || movie.thumb_url || "";
}
