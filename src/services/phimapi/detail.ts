import type { MovieDetail } from "../../types/movie";
import { requestPhimApi } from "./http";
import { parsePhimApiDetail } from "./parsers";

async function getPhimApiDetail(slug: string): Promise<MovieDetail | null> {
  try {
    const payload = await requestPhimApi<Record<string, unknown>>(`/phim/${slug}`);
    const detail = parsePhimApiDetail(payload, "phimapi");
    return detail.movie.slug ? detail : null;
  } catch {
    return null;
  }
}

export async function getMovieDetail(slug: string): Promise<MovieDetail> {
  const detail = await getPhimApiDetail(slug);
  if (!detail) throw new Error(`Không tải được phim ${slug} từ PhimAPI.`);
  return detail;
}
