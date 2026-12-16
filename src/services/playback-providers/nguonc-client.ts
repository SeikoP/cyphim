import { getOptionalEnv } from "../../lib/env";
import { fetchWithTimeout } from "../../lib/fetch-timeout";
import { parseNguoncDetail, parseNguoncSearch, type NguoncMovieDetail, type NguoncMovieSummary } from "./nguonc-parsers";

const NGUONC_API_BASE = (getOptionalEnv("VITE_NGUONC_BASE_URL") || "https://phim.nguonc.com/api").replace(/\/+$/, "");
const NGUONC_TIMEOUT_MS = 8_000;

async function requestNguonc(path: string): Promise<unknown> {
  const response = await fetchWithTimeout(`${NGUONC_API_BASE}${path}`, { headers: { Accept: "application/json" } }, NGUONC_TIMEOUT_MS);
  if (!response.ok) throw new Error(`NguonC lỗi ${response.status}`);
  const bodyText = await response.text();
  // Cloudflare có thể trả trang HTML chặn bot thay vì JSON.
  if (/^\s*</.test(bodyText)) throw new Error("NguonC trả về HTML");
  return JSON.parse(bodyText) as unknown;
}

export async function searchNguoncMovies(keyword: string): Promise<NguoncMovieSummary[]> {
  return parseNguoncSearch(await requestNguonc(`/films/search?keyword=${encodeURIComponent(keyword)}`));
}

export async function getNguoncMovieDetail(slug: string): Promise<NguoncMovieDetail | null> {
  return parseNguoncDetail(await requestNguonc(`/film/${encodeURIComponent(slug)}`));
}
