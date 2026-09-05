import type { MovieDetail } from "../../types/movie";
import { requestPhimApi } from "./http";
import { parsePhimApiDetail, parsePhimApiImages, parsePhimApiKeywords, parsePhimApiPeople } from "./parsers";
import type { MovieKeyword, MoviePerson, PhimApiMovieImage } from "../../types/phimapi";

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

export async function getMoviePeople(slug: string): Promise<MoviePerson[]> {
  const payload = await requestPhimApi<Record<string, unknown>>(`/v1/api/phim/${encodeURIComponent(slug)}/peoples`);
  return parsePhimApiPeople(payload);
}

export async function getMovieKeywords(slug: string): Promise<MovieKeyword[]> {
  const payload = await requestPhimApi<Record<string, unknown>>(`/v1/api/phim/${encodeURIComponent(slug)}/keywords`);
  return parsePhimApiKeywords(payload);
}

export async function getMovieImages(slug: string): Promise<PhimApiMovieImage[]> {
  const payload = await requestPhimApi<Record<string, unknown>>(`/v1/api/phim/${encodeURIComponent(slug)}/images`);
  return parsePhimApiImages(payload);
}
