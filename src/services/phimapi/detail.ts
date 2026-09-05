import type { MovieDetail } from "../../types/movie";
import { requestPhimApi } from "./http";
import { parsePhimApiDetail } from "./parsers";

async function getDetail(path: string): Promise<MovieDetail | null> {
  try {
    const payload = await requestPhimApi<Record<string, unknown>>(path);
    const detail = parsePhimApiDetail(payload, "phimapi");
    return detail.movie.slug ? detail : null;
  } catch {
    return null;
  }
}

export async function getMovieDetail(slug: string): Promise<MovieDetail> {
  const detail = await getDetail(`/phim/${encodeURIComponent(slug)}`);
  if (!detail) throw new Error(`Không tải được phim ${slug} từ PhimAPI.`);
  return detail;
}

export function getMovieDetailById(id: string): Promise<MovieDetail | null> {
  return getDetail(`/phim/id/${encodeURIComponent(id)}`);
}

export function getMovieDetailByTmdb(type: "movie" | "tv", id: string | number): Promise<MovieDetail | null> {
  return getDetail(`/tmdb/${type}/${encodeURIComponent(String(id))}`);
}

export function getMovieDetailByImdb(id: string): Promise<MovieDetail | null> {
  return getDetail(`/imdb/title/${encodeURIComponent(id)}`);
}
