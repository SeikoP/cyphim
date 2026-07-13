import { getOptionalEnv } from "../lib/env";
import { resolveCanonicalMovieKey } from "../lib/movie-identity";
import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import { CyphimRuntimeError } from "../runtime/core/errors";
import type { Movie, MovieDetail, MovieSourceId, PaginatedResponse } from "../types/movie";
import { calculateWordMatchPercentage, matchAbbreviation, normalizeText, VIETNAMESE_SYNONYMS } from "./fuzzySearch";
import { mergeMovieSourceDetails, normalizeEpisodeKey } from "./movie-source-merge";
import { decodeUnicode, normalizeDescription } from "./text";

export { decodeUnicode } from "./text";

// OPhim — nguồn chính (mặc định https://ophim1.com, override qua VITE_OPHIM_BASE_URL)
const OPHIM_BASE = (getOptionalEnv("VITE_OPHIM_BASE_URL") || "https://ophim1.com").replace(/\/+$/, "");
const OPHIM_BASE_CANDIDATES = Array.from(new Set([OPHIM_BASE, "https://ophim1.com"]));
const OPHIM_CDN = "https://img.ophim.live/uploads/movies/";
const PHIMAPI_BASE = (getOptionalEnv("VITE_PHIMAPI_BASE_URL") || "https://phimapi.com").replace(/\/+$/, "");
const PHIMAPI_BASE_CANDIDATES = Array.from(new Set([PHIMAPI_BASE, "https://phimapi.com"]));

const MOVIE_SOURCE_LABELS: Record<MovieSourceId, string> = {
  phimapi: "PhimAPI",
  ophim: "OPhim",
};

export interface TaxonomyOption {
  name: string;
  slug: string;
}

export type OPhimListType =
  | "phim-moi-cap-nhat"
  | "phim-bo"
  | "phim-le"
  | "hoat-hinh"
  | "tv-shows"
  | "subteam";

export type OPhimSortField = "modified.time" | "_id" | "year";
export type OPhimSortType = "asc" | "desc";

export interface OPhimBrowseFilters {
  sortField?: OPhimSortField;
  sortType?: OPhimSortType;
  year?: number | string;
  country?: string;
  category?: string;
}

const TAXONOMY_CACHE_KEY = "taxonomy_options_v2";
const TMDB_IMAGE_GALLERY_CACHE_PREFIX = "tmdb_image_gallery_v1_";

function normalizeSlug(value: string): string {
  return decodeUnicode(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

// Chuyển relative path của OPhim thành URL tuyệt đối
function ophimImageUrl(path: string): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const clean = path.replace(/^\/+/, "");
  if (clean.startsWith("uploads/")) return `https://img.ophim.live/${clean}`;
  return `${OPHIM_CDN}${clean}`;
}

async function requestOphim<T>(path: string): Promise<T> {
  let lastError: Error | null = null;

  for (const base of OPHIM_BASE_CANDIDATES) {
    const url = `${base}${path}`;
    try {
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      const bodyText = await response.text();
      if (!response.ok) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "ophim-http",
          message: `OPhim API lỗi ${response.status}`,
          context: { status: response.status, path, base },
        });
      }
      if (/^\s*</.test(bodyText)) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "ophim-html-response",
          message: "OPhim trả về HTML",
          context: { path, base },
        });
      }
      const data = JSON.parse(bodyText) as Record<string, unknown>;
      // Cả v1 ("success") lẫn old (true) đều hợp lệ
      if (data.status === "error" || data.status === false) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "ophim-status-error",
          message: "OPhim status error",
          context: { path, base },
        });
      }
      return data as T;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError || new CyphimRuntimeError({
    kind: "api",
    code: "ophim-unreachable",
    message: "Không thể gọi OPhim API.",
    context: { path },
  });
}

async function requestPhimApi<T>(path: string): Promise<T> {
  let lastError: Error | null = null;

  for (const base of PHIMAPI_BASE_CANDIDATES) {
    const url = `${base}${path}`;
    try {
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      const bodyText = await response.text();
      if (!response.ok) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-http",
          message: `PhimAPI lỗi ${response.status}`,
          context: { status: response.status, path, base },
        });
      }
      if (/^\s*</.test(bodyText)) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-html-response",
          message: "PhimAPI trả về HTML",
          context: { path, base },
        });
      }
      const data = JSON.parse(bodyText) as Record<string, unknown>;
      if (data.status === "error" || data.status === false) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-status-error",
          message: "PhimAPI status error",
          context: { path, base },
        });
      }
      return data as T;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError || new CyphimRuntimeError({
    kind: "api",
    code: "phimapi-unreachable",
    message: "Không thể gọi PhimAPI.",
    context: { path },
  });
}

async function requestPreferredMovieSource<T>(phimApiPath: string, ophimPath: string): Promise<T> {
  try {
    return await requestPhimApi<T>(phimApiPath);
  } catch (phimApiError) {
    try {
      return await requestOphim<T>(ophimPath);
    } catch (ophimError) {
      throw phimApiError instanceof Error ? phimApiError : ophimError;
    }
  }
}

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeEpisodes(
  rawEpisodes: unknown,
  source?: { id: MovieSourceId; label: string; movieSlug: string }
): MovieDetail["episodes"] {
  if (!Array.isArray(rawEpisodes)) return [];

  return rawEpisodes.map((server) => {
    const s = server as { server_name?: string; items?: unknown[]; server_data?: unknown[] };
    const items = Array.isArray(s.server_data) ? s.server_data : Array.isArray(s.items) ? s.items : [];
    const sourceServerName = s.server_name;
    return {
      server_name: source ? `${source.label} · ${sourceServerName || "Server"}` : sourceServerName,
      source: source?.id,
      sourceLabel: source?.label,
      sourceServerName,
      items: items.map((item) => {
        const episode = item as { name?: string; slug?: string; embed?: string; m3u8?: string; link_embed?: string; link_m3u8?: string };
        const name = episode.name || "Tập";
        const slug = episode.slug;
        return {
          name,
          slug,
          link_embed: episode.link_embed || episode.embed,
          link_m3u8: episode.link_m3u8 || episode.m3u8 || "",
          source: source?.id,
          sourceLabel: source?.label,
          sourceSlug: source?.movieSlug,
          sourceServerName,
          episodeKey: normalizeEpisodeKey(name, slug),
        };
      })
    };
  });
}

// ─── OPhim parsers ──────────────────────────────────────────────────────────────────────────────

function parseOphimList(payload: Record<string, unknown>, page: number): PaginatedResponse<Movie> {
  const data = (payload.data || payload) as Record<string, unknown>;
  const rawItems = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
  const p = ((data.params as Record<string, unknown> | undefined)?.pagination ?? data.pagination) as
    | { totalItems?: number; totalItemsPerPage?: number; currentPage?: number }
    | undefined;
  const totalItems = p?.totalItems ?? 0;
  const perPage = p?.totalItemsPerPage ?? 24;
  const totalPages = perPage > 0 ? Math.ceil(totalItems / perPage) : page;
  const currentPage = p?.currentPage ?? page;

  const movies: Movie[] = rawItems.map((item) => {
    const tmdb = parseExternalScore(item.tmdb);
    const imdb = parseExternalScore(item.imdb);
    const year = item.year ? Number(item.year) : undefined;
    const slug = String(item.slug ?? "");
    const name = decodeUnicode(String(item.name ?? ""));
    const originName = String(item.origin_name ?? "");

    return {
      slug,
      canonicalMovieKey: resolveCanonicalMovieKey({
        tmdbId: tmdb?.id,
        imdbId: imdb?.id,
        originName,
        name,
        year,
        slug,
      }) || undefined,
      name,
      origin_name: originName,
      thumb_url: ophimImageUrl(String(item.thumb_url ?? "")),
      poster_url: ophimImageUrl(String(item.poster_url ?? "")),
      year,
      quality: String(item.quality ?? ""),
      lang: String(item.lang ?? ""),
      time: String(item.time ?? ""),
      episode_current: String(item.episode_current ?? ""),
      category: Array.isArray(item.category) ? (item.category as Movie["category"]) : [],
      country: Array.isArray(item.country) ? (item.country as Movie["country"]) : [],
      tmdb,
      imdb: imdb
        ? {
            id: imdb.id,
            vote_average: imdb.vote_average,
            vote_count: imdb.vote_count,
          }
        : undefined,
    };
  });

  return { items: movies, pagination: { currentPage, totalPages } };
}

function parseOphimDetail(payload: Record<string, unknown>, sourceId?: MovieSourceId): MovieDetail {
  const data = (payload.data || payload) as Record<string, unknown>;
  const raw = ((data.item || data.movie) ?? {}) as Record<string, unknown>;
  const category = Array.isArray(raw.category) ? (raw.category as Movie["category"]) : [];
  const country = Array.isArray(raw.country) ? (raw.country as Movie["country"]) : [];
  const slug = String(raw.slug ?? "");
  const sourceLabel = sourceId ? MOVIE_SOURCE_LABELS[sourceId] : undefined;
  const episodes = normalizeEpisodes(
    raw.episodes ?? data.episodes ?? payload.episodes,
    sourceId && sourceLabel ? { id: sourceId, label: sourceLabel, movieSlug: slug } : undefined
  );
  const parsedTmdb = parseExternalScore(raw.tmdb);
  const parsedImdb = parseExternalScore(raw.imdb);
  const name = decodeUnicode(String(raw.name ?? ""));
  const originName = String(raw.origin_name ?? "");
  const year = raw.year ? Number(raw.year) : undefined;

  return {
    movie: {
      slug,
      canonicalMovieKey: resolveCanonicalMovieKey({
        tmdbId: parsedTmdb?.id,
        imdbId: parsedImdb?.id,
        originName,
        name,
        year,
        slug,
      }) || undefined,
      name,
      origin_name: originName,
      content: normalizeDescription(String((raw.content ?? raw.description) ?? "")),
      thumb_url: ophimImageUrl(String(raw.thumb_url ?? "")),
      poster_url: ophimImageUrl(String(raw.poster_url ?? "")),
      year,
      quality: String(raw.quality ?? ""),
      lang: String(raw.lang ?? ""),
      time: String(raw.time ?? ""),
      episode_current: String(raw.episode_current ?? ""),
      director: normalizeStringList(raw.director),
      actor: normalizeStringList(raw.actor ?? raw.casts),
      category,
      country,
      tmdb: parsedTmdb,
      imdb: parsedImdb
        ? {
            id: parsedImdb.id,
            vote_average: parsedImdb.vote_average,
            vote_count: parsedImdb.vote_count,
          }
        : undefined,
      source: sourceId,
      sourceLabel,
      sourceRefs: sourceId && slug ? { [sourceId]: { slug } } : undefined,
    },
    episodes,
  };
}

export async function getNewMovies(page: number): Promise<PaginatedResponse<Movie>> {
  const payload = await requestPreferredMovieSource<Record<string, unknown>>(
    `/danh-sach/phim-moi-cap-nhat?page=${page}`,
    `/v1/api/danh-sach/phim-moi-cap-nhat?page=${page}`
  );
  return parseOphimList(payload, page);
}

function appendBrowseFilters(params: URLSearchParams, filters?: OPhimBrowseFilters): URLSearchParams {
  if (!filters) return params;

  if (filters.sortField) {
    params.set("sort_field", filters.sortField);
  }
  if (filters.sortType) {
    params.set("sort_type", filters.sortType);
  }
  if (filters.year) {
    params.set("year", String(filters.year));
  }
  if (filters.country) {
    params.set("country", filters.country);
  }
  if (filters.category) {
    params.set("category", filters.category);
  }

  return params;
}

export async function getCatalogMovies(
  listType: OPhimListType,
  page: number,
  filters?: OPhimBrowseFilters
): Promise<PaginatedResponse<Movie>> {
  const params = appendBrowseFilters(new URLSearchParams({ page: String(page) }), filters);
  const path = `/v1/api/danh-sach/${listType}?${params.toString()}`;
  const payload = await requestPreferredMovieSource<Record<string, unknown>>(path, path);
  return parseOphimList(payload, page);
}

export async function getHomeLatestMovies(): Promise<Movie[]> {
  const payload = await requestOphim<Record<string, unknown>>("/v1/api/home");
  const data = (payload.data || payload) as Record<string, unknown>;
  const items = Array.isArray(data.items) ? data.items as Record<string, unknown>[] : [];

  return items.map((item) => ({
    slug: String(item.slug ?? ""),
    _id: String(item._id ?? ""),
    name: decodeUnicode(String(item.name ?? "")),
    origin_name: String(item.origin_name ?? ""),
    thumb_url: ophimImageUrl(String(item.thumb_url ?? "")),
    poster_url: ophimImageUrl(String(item.poster_url ?? item.thumb_url ?? "")),
    year: item.year ? Number(item.year) : undefined,
    quality: String(item.quality ?? ""),
    lang: String(item.lang ?? ""),
    time: String(item.time ?? ""),
    episode_current: String(item.episode_current ?? ""),
    category: Array.isArray(item.category) ? (item.category as Movie["category"]) : [],
    country: Array.isArray(item.country) ? (item.country as Movie["country"]) : [],
    content: normalizeDescription(String(item.content ?? item.description ?? "")),
  }));
}

async function getPhimApiDetail(slug: string): Promise<MovieDetail | null> {
  try {
    const payload = await requestPhimApi<Record<string, unknown>>(`/phim/${slug}`);
    const detail = parseOphimDetail(payload, "phimapi");
    return detail.movie.slug ? detail : null;
  } catch {
    return null;
  }
}

async function getOphimDetail(slug: string): Promise<MovieDetail | null> {
  try {
    const payload = await requestOphim<Record<string, unknown>>(`/v1/api/phim/${slug}`);
    const detail = parseOphimDetail(payload, "ophim");
    return detail.movie.slug ? detail : null;
  } catch {
    return null;
  }
}

function scoreMovieSourceMatch(target: Movie, candidate: Movie): number {
  let score = 0;
  const targetTmdbId = target.tmdb?.id ? String(target.tmdb.id) : "";
  const candidateTmdbId = candidate.tmdb?.id ? String(candidate.tmdb.id) : "";
  const targetImdbId = target.imdb?.id ? String(target.imdb.id) : "";
  const candidateImdbId = candidate.imdb?.id ? String(candidate.imdb.id) : "";
  const tmdbMatches = Boolean(targetTmdbId && candidateTmdbId && targetTmdbId === candidateTmdbId);
  const imdbMatches = Boolean(targetImdbId && candidateImdbId && targetImdbId === candidateImdbId);
  const externalIdMatches = tmdbMatches || imdbMatches;

  if (targetTmdbId && candidateTmdbId && targetTmdbId !== candidateTmdbId) return 0;
  if (targetImdbId && candidateImdbId && targetImdbId !== candidateImdbId) return 0;
  if (tmdbMatches) score += 100;
  if (imdbMatches) score += 100;

  const targetOrigin = normalizeText(decodeUnicode(target.origin_name || target.original_name || ""));
  const candidateOrigin = normalizeText(decodeUnicode(candidate.origin_name || candidate.original_name || ""));
  const targetName = normalizeText(decodeUnicode(target.name || ""));
  const candidateName = normalizeText(decodeUnicode(candidate.name || ""));

  if (targetOrigin && candidateOrigin && targetOrigin === candidateOrigin) score += 60;
  if (targetName && candidateName && targetName === candidateName) score += 45;
  if (targetOrigin && candidateName && targetOrigin === candidateName) score += 35;
  if (targetName && candidateOrigin && targetName === candidateOrigin) score += 35;

  if (target.year && candidate.year) {
    const yearDistance = Math.abs(target.year - candidate.year);
    if (yearDistance > 2 && !externalIdMatches) return 0;
    if (yearDistance === 0) score += 15;
    else if (yearDistance <= 1) score += 8;
    else if (yearDistance > 2) score -= 30;
  }

  return score;
}

async function findPhimApiCounterpart(target: Movie): Promise<MovieDetail | null> {
  const queries = Array.from(new Set([
    target.origin_name,
    target.original_name,
    target.name,
  ]
    .map((value) => decodeUnicode(value || "").trim())
    .filter((value) => value.length >= 2)));

  for (const query of queries.slice(0, 3)) {
    try {
      const encoded = encodeURIComponent(query);
      const payload = await requestPhimApi<Record<string, unknown>>(`/v1/api/tim-kiem?keyword=${encoded}&page=1`);
      const candidates = parseOphimList(payload, 1).items ?? [];
      const best = candidates
        .map((movie) => ({ movie, score: scoreMovieSourceMatch(target, movie) }))
        .sort((left, right) => right.score - left.score)[0];

      if (best && best.score >= 70) {
        const detail = await getPhimApiDetail(best.movie.slug);
        if (detail && scoreMovieSourceMatch(target, detail.movie) >= 70) return detail;
      }
    } catch {
      continue;
    }
  }

  return null;
}

async function findOphimCounterpart(target: Movie): Promise<MovieDetail | null> {
  const queries = Array.from(new Set([
    target.origin_name,
    target.original_name,
    target.name,
  ]
    .map((value) => decodeUnicode(value || "").trim())
    .filter((value) => value.length >= 2)));

  for (const query of queries.slice(0, 3)) {
    try {
      const encoded = encodeURIComponent(query);
      const payload = await requestOphim<Record<string, unknown>>(`/v1/api/tim-kiem?keyword=${encoded}&page=1`);
      const candidates = parseOphimList(payload, 1).items ?? [];
      const best = candidates
        .map((movie) => ({ movie, score: scoreMovieSourceMatch(target, movie) }))
        .sort((left, right) => right.score - left.score)[0];

      if (best && best.score >= 70) {
        const detail = await getOphimDetail(best.movie.slug);
        if (detail && scoreMovieSourceMatch(target, detail.movie) >= 70) return detail;
      }
    } catch {
      continue;
    }
  }

  return null;
}

export async function getMovieDetail(slug: string): Promise<MovieDetail> {
  const [phimApiDetail, ophimDetail] = await Promise.all([
    getPhimApiDetail(slug),
    getOphimDetail(slug),
  ]);

  const primaryDetail = phimApiDetail || ophimDetail;
  if (!primaryDetail) {
    const payload = await requestPreferredMovieSource<Record<string, unknown>>(`/phim/${slug}`, `/v1/api/phim/${slug}`);
    return parseOphimDetail(payload);
  }

  const counterpart = primaryDetail.movie.source === "phimapi"
    ? ophimDetail || await findOphimCounterpart(primaryDetail.movie)
    : phimApiDetail || await findPhimApiCounterpart(primaryDetail.movie);

  return mergeMovieSourceDetails(counterpart ? [primaryDetail, counterpart] : [primaryDetail]);
}

export async function searchMovies(keyword: string): Promise<Movie[]> {
  const trimmed = keyword.trim();
  if (!trimmed) return [];
  const [directResults, actorResults] = await Promise.all([
    searchOphimByVariants(trimmed, generateSearchVariants(trimmed)),
    searchActorRelatedMovies(trimmed),
  ]);

  const results = actorResults.length > 0 ? actorResults : directResults;
  return rankSearchResults(mergeSearchResults(results), trimmed);
}

async function searchOphimByVariants(keyword: string, variants: string[]): Promise<Movie[]> {
  const allResults: Movie[] = [];
  const seen = new Set<string>();

  for (const variant of variants) {
    if (!variant || variant.length < 2) continue;

    const encoded = encodeURIComponent(variant);

    const variantResults: Movie[] = [];

    try {
      const [ophim1, ophim2] = await Promise.allSettled([
        requestPreferredMovieSource<Record<string, unknown>>(
          `/v1/api/tim-kiem?keyword=${encoded}&page=1`,
          `/v1/api/tim-kiem?keyword=${encoded}&page=1`
        ),
        requestPreferredMovieSource<Record<string, unknown>>(
          `/v1/api/tim-kiem?keyword=${encoded}&page=2`,
          `/v1/api/tim-kiem?keyword=${encoded}&page=2`
        ),
      ]);

      const ophimItems1 = ophim1.status === "fulfilled" ? parseOphimList(ophim1.value, 1).items ?? [] : [];
      const ophimItems2 = ophim2.status === "fulfilled" ? parseOphimList(ophim2.value, 2).items ?? [] : [];
      variantResults.push(...ophimItems1, ...ophimItems2);

      for (const movie of variantResults) {
        if (movie?.slug && !seen.has(movie.slug)) {
          seen.add(movie.slug);
          allResults.push(movie);
        }
      }

      // Nếu đã có đủ kết quả (>= 15), dừng lại
      if (allResults.length >= 15) break;
    } catch {
      // Bỏ qua lỗi của biến thể hiện tại để không chặn UX
    }
  }

  return rankSearchResults(allResults, keyword);
}

function mergeSearchResults(movies: Movie[]): Movie[] {
  const merged: Movie[] = [];
  const seen = new Map<string, number>();
  for (const movie of movies) {
    const key = movie.slug || movie._id || `${movie.name}-${movie.origin_name}`;
    if (!key) continue;
    const existingIndex = seen.get(key);
    if (existingIndex !== undefined) {
      const existing = merged[existingIndex];
      if (movie.searchMatchKind === "actor" && existing.searchMatchKind !== "actor") {
        merged[existingIndex] = { ...existing, searchMatchKind: "actor", searchMatchedPerson: movie.searchMatchedPerson };
      }
      continue;
    }
    seen.set(key, merged.length);
    merged.push(movie);
  }
  return merged;
}

function isLikelyPersonQuery(keyword: string): boolean {
  const words = keyword.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length > 5) return false;
  const normalized = normalizeText(keyword);
  const titleWords = ["phim", "tap", "season", "movie", "series", "anime", "hoat hinh"];
  return !titleWords.some((word) => normalized.includes(word));
}

function getTmdbCreditTitle(credit: TmdbMovie | TmdbPersonCredit): string {
  return credit.title || credit.name || credit.original_title || credit.original_name || "";
}

function getTmdbCreditOriginalTitle(credit: TmdbMovie | TmdbPersonCredit): string {
  return credit.original_title || credit.original_name || credit.title || credit.name || "";
}

function getTmdbCreditYear(credit: TmdbMovie | TmdbPersonCredit): number | undefined {
  const value = credit.release_date || credit.first_air_date || "";
  const year = value.match(/\b(19|20)\d{2}\b/)?.[0];
  return year ? Number(year) : undefined;
}

function pickPersonCreditTitleRefs(input: {
  person: TmdbPersonSearchResult;
  credits: TmdbPersonCredit[];
}): Array<{ title: string; year?: number }> {
  const credits = [
    ...(input.person.known_for ?? []),
    ...input.credits,
  ]
    .filter((credit) => credit.media_type === "movie" || credit.media_type === "tv" || !credit.media_type)
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))
    .slice(0, 30);

  const refs: Array<{ title: string; year?: number }> = [];
  const seen = new Set<string>();
  for (const credit of credits) {
    const year = getTmdbCreditYear(credit);
    for (const title of [getTmdbCreditTitle(credit), getTmdbCreditOriginalTitle(credit)]) {
      const trimmed = title.trim();
      if (trimmed.length < 2) continue;
      const key = `${normalizeText(trimmed)}-${year ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      refs.push({ title: trimmed, year });
    }
  }
  return refs.slice(0, 24);
}

function getPersonAliases(keyword: string, person: TmdbPersonSearchResult, details?: TmdbPersonDetails): string[] {
  return Array.from(new Set([
    keyword,
    person.name,
    person.original_name,
    ...(details?.also_known_as ?? []),
  ]
    .map((value) => decodeUnicode(value || "").trim())
    .filter((value) => value.length >= 2)));
}

function isMovieTitleMatch(movie: Movie, creditTitle: string): boolean {
  const target = normalizeText(decodeUnicode(creditTitle)).trim();
  if (target.length < 2) return false;

  const values = [
    movie.name,
    movie.origin_name,
    movie.original_name,
  ]
    .map((value) => normalizeText(decodeUnicode(value || "")).trim())
    .filter((value) => value.length >= 2);

  return values.some((value) => value === target || value.includes(target) || target.includes(value));
}

function isMovieCreditMatch(movie: Movie, credit: { title: string; year?: number }): boolean {
  if (!isMovieTitleMatch(movie, credit.title)) return false;
  if (!credit.year || !movie.year) return true;
  return Math.abs(movie.year - credit.year) <= 1;
}

function hasPersonTag(movie: Movie, aliases: string[]): boolean {
  const normalizedAliases = aliases.map((alias) => normalizeText(alias)).filter((alias) => alias.length >= 2);
  const people = [
    ...(Array.isArray(movie.actor) ? movie.actor : []),
    ...(Array.isArray(movie.casts) ? movie.casts : []),
    ...(Array.isArray(movie.director) ? movie.director : typeof movie.director === "string" ? [movie.director] : []),
  ].map((value) => normalizeText(decodeUnicode(value || "")));

  return people.some((personName) => normalizedAliases.some((alias) => personName === alias));
}

async function getOphimMovieDetailMovie(slug: string): Promise<Movie | null> {
  try {
    const detail = await getMovieDetail(slug);
    return detail.movie;
  } catch {
    return null;
  }
}

async function searchActorTaggedMovies(aliases: string[]): Promise<Movie[]> {
  const aliasResults = await Promise.allSettled(
    aliases.slice(0, 8).map((alias) => searchOphimByVariants(alias, generateSearchVariants(alias).slice(0, 2)))
  );
  const candidates = mergeSearchResults(aliasResults.flatMap((result) => result.status === "fulfilled" ? result.value : []));
  const detailResults = await Promise.allSettled(
    candidates.slice(0, 24).map(async (candidate) => {
      const detailMovie = await getOphimMovieDetailMovie(candidate.slug);
      if (!detailMovie || !hasPersonTag(detailMovie, aliases)) return null;
      return { ...candidate, ...detailMovie };
    })
  );

  return detailResults
    .flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
}

async function searchActorRelatedMovies(keyword: string): Promise<Movie[]> {
  if (!isLikelyPersonQuery(keyword)) return [];

  try {
    const personQueries = Array.from(new Set([keyword, normalizeText(keyword)]))
      .map((query) => query.trim())
      .filter((query) => query.length >= 2);
    const personPayloads = await Promise.allSettled(
      personQueries.flatMap((query) => ["vi-VN", "en-US"].map((language) => {
        const params = new URLSearchParams({
          query,
          language,
          include_adult: "false",
          page: "1",
        });
        return tmdbRequest<{ results: TmdbPersonSearchResult[] }>(`/search/person?${params.toString()}`);
      }))
    );
    const people = personPayloads.flatMap((result) => result.status === "fulfilled" ? result.value.results ?? [] : []);
    const person = people
      .filter((item) => item.known_for_department === "Acting" || (item.known_for ?? []).length > 0)
      .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0))[0];

    if (!person || (person.popularity ?? 0) < 1) return [];

    const [detailsResult, creditsPayload] = await Promise.all([
      tmdbRequest<TmdbPersonDetails>(`/person/${person.id}?language=en-US`).catch(() => undefined),
      tmdbRequest<{ cast?: TmdbPersonCredit[]; crew?: TmdbPersonCredit[] }>(`/person/${person.id}/combined_credits?language=vi-VN`),
    ]);
    const aliases = getPersonAliases(keyword, person, detailsResult);
    const titleRefs = pickPersonCreditTitleRefs({
      person,
      credits: creditsPayload.cast ?? [],
    });

    const [titleResults, taggedMovies] = await Promise.all([
      Promise.allSettled(titleRefs.slice(0, 18).map(async (titleRef) => {
        const movies = await searchOphimByVariants(titleRef.title, generateSearchVariants(titleRef.title).slice(0, 2));
        return movies.filter((movie) => isMovieCreditMatch(movie, titleRef));
      })),
      searchActorTaggedMovies(aliases),
    ]);
    return mergeSearchResults([
      ...taggedMovies,
      ...titleResults.flatMap((result) => result.status === "fulfilled" ? result.value : []),
    ])
      .map((movie) => ({
        ...movie,
        searchMatchKind: "actor" as const,
        searchMatchedPerson: keyword,
        actor: Array.from(new Set([...(Array.isArray(movie.actor) ? movie.actor : []), person.name, keyword])),
      }));
  } catch {
    return [];
  }
}

/**
 * Tạo các biến thể của keyword để tăng khả năng tìm thấy kết quả
 */
function generateSearchVariants(keyword: string): string[] {
  const variants: string[] = [];
  const normalized = normalizeText(keyword);
  const words = keyword.trim().split(/\s+/).filter(Boolean);

  // 1. Keyword gốc (ưu tiên cao nhất)
  variants.push(keyword);

  // 2. Keyword không dấu (nếu khác với gốc)
  if (normalized !== keyword.toLowerCase() && normalized.length >= 2) {
    variants.push(normalized);
  }

  // 3. Thử từ đồng nghĩa (chỉ nếu có nhiều từ)
  if (words.length >= 2) {
    const normalizedLower = normalized.toLowerCase();
    for (const [viet, engs] of Object.entries(VIETNAMESE_SYNONYMS)) {
      if (normalizedLower.includes(viet)) {
        // Chỉ thử từ đồng nghĩa đầu tiên
        const eng = engs[0];
        if (eng) {
          const replaced = normalizedLower.replace(viet, eng);
          if (replaced !== normalizedLower && replaced.length >= 3) {
            variants.push(replaced);
          }
        }
        break; // Chỉ thử 1 từ đồng nghĩa để tránh quá nhiều biến thể
      }
    }
  }

  // 4. Từng từ riêng lẻ (chỉ nếu có >= 3 từ và không tìm thấy kết quả)
  if (words.length >= 3) {
    // Thử từ dài nhất
    const longestWord = words.reduce((a, b) => a.length > b.length ? a : b);
    if (longestWord.length >= 4) {
      variants.push(longestWord);
    }
  }

  // 5. Loại bỏ các từ phổ biến không cần thiết (chỉ nếu có >= 3 từ)
  if (words.length >= 3) {
    const stopWords = ["phim", "tap", "full", "vietsub", "thuyet", "minh", "bo", "le"];
    const filtered = words.filter(w => !stopWords.includes(normalizeText(w).toLowerCase()));
    if (filtered.length > 0 && filtered.length < words.length && filtered.length >= 2) {
      variants.push(filtered.join(" "));
    }
  }

  // Loại bỏ trùng lặp, giữ thứ tự, lọc các biến thể hợp lệ
  const unique = [...new Set(variants)]
    .map(v => v.trim())
    .filter(v => v.length >= 2); // Chỉ giữ biến thể >= 2 ký tự

  // Giới hạn tối đa 5 biến thể để tối ưu performance
  return unique.slice(0, 5);
}

/**
 * Re-rank kết quả tìm kiếm client-side theo độ khớp với keyword.
 * Score cao = hiển thị trước.
 * Hỗ trợ tìm kiếm mờ (fuzzy) cho tiếng Việt không chính xác.
 */
export function rankSearchResults(movies: Movie[], keyword: string): Movie[] {
  const kw = normalizeText(keyword);
  const kwParts = kw.split(/\s+/).filter(Boolean);

  function score(m: Movie): number {
    const title = normalizeText(decodeUnicode(m.name || ""));
    const origin = normalizeText(decodeUnicode(m.origin_name || m.original_name || ""));
    const actorArray = Array.isArray(m.actor) ? m.actor : (m.actor ? [m.actor] : []);
    const directorArray = Array.isArray(m.director) ? m.director : (m.director ? [m.director] : []);
    const actor = normalizeText(actorArray.join(" "));
    const director = normalizeText(directorArray.join(" "));
    let s = 0;

    // Khớp hoàn toàn tên tiếng Việt
    if (title === kw) s += 100;
    else if (title.startsWith(kw)) s += 70;
    else if (title.includes(kw)) s += 40;
    else {
      // Fuzzy match: tính % từ khớp
      const matchPercent = calculateWordMatchPercentage(keyword, m.name || "");
      if (matchPercent > 0) {
        s += matchPercent * 35;
      }
    }

    // Khớp hoàn toàn tên gốc
    if (origin === kw) s += 80;
    else if (origin.startsWith(kw)) s += 55;
    else if (origin.includes(kw)) s += 30;
    else {
      // Fuzzy match cho tên gốc
      const matchPercent = calculateWordMatchPercentage(keyword, m.origin_name || m.original_name || "");
      if (matchPercent > 0) {
        s += matchPercent * 25;
      }
    }

    // Khớp từng từ (mỗi từ khớp trong title +15, trong origin +10)
    for (const part of kwParts) {
      if (title.includes(part)) s += 15;
      if (origin.includes(part)) s += 10;

      // Tìm trong diễn viên và đạo diễn
      if (actor.includes(part)) s += 12;
      if (director.includes(part)) s += 12;
    }

    // Xử lý các từ viết tắt phổ biến
    if (matchAbbreviation(keyword, title) || matchAbbreviation(keyword, origin)) {
      s += 90;
    }

    // Ưu tiên phim mới hơn
    if (m.year) s += Math.min((m.year - 2000) * 0.5, 15);

    return s;
  }

  return [...movies].sort((a, b) => score(b) - score(a));
}

export async function getCategoryMovies(
  type: "the-loai" | "quoc-gia",
  slug: string,
  page: number,
  filters?: OPhimBrowseFilters
): Promise<PaginatedResponse<Movie>> {
  const params = appendBrowseFilters(new URLSearchParams({ page: String(page) }), filters);
  const path = `/v1/api/${type}/${slug}?${params.toString()}`;
  const payload = await requestOphim<Record<string, unknown>>(path);
  return parseOphimList(payload, page);
}

export async function getTaxonomyOptions(): Promise<{ categories: TaxonomyOption[]; countries: TaxonomyOption[] }> {
  const cached = readCachedTaxonomy();
  if (cached) return cached;

  const categoryPool: TaxonomyOption[] = [];
  const countryPool: TaxonomyOption[] = [];

  // OPhim đã trả category/country đầy đủ trong list items — không cần gọi detail từng phim
  for (let page = 1; page <= 3; page += 1) {
    try {
      const latest = await getNewMovies(page);
      for (const movie of latest.items || []) {
        const cats = (movie.category || []).filter((c) => c.slug && c.name) as TaxonomyOption[];
        const ctrs = (movie.country || []).filter((c) => c.slug && c.name) as TaxonomyOption[];
        categoryPool.push(...cats);
        countryPool.push(...ctrs);
      }
      if (uniqueOptions(categoryPool).length >= 15 && uniqueOptions(countryPool).length >= 8) break;
    } catch {
      continue;
    }
  }

  const result = {
    categories: sortOptions(uniqueOptions(categoryPool)).slice(0, 30),
    countries: sortOptions(uniqueOptions(countryPool)).slice(0, 30)
  };

  if (result.categories.length === 0 || result.countries.length === 0) {
    const fallback = {
      categories: [
        { name: "Hành Động", slug: "hanh-dong" },
        { name: "Tình Cảm", slug: "tinh-cam" },
        { name: "Hoạt Hình", slug: "hoat-hinh" },
        { name: "Hài Hước", slug: "hai-huoc" }
      ],
      countries: [
        { name: "Việt Nam", slug: "viet-nam" },
        { name: "Hàn Quốc", slug: "han-quoc" },
        { name: "Trung Quốc", slug: "trung-quoc" },
        { name: "Nhật Bản", slug: "nhat-ban" }
      ]
    };
    writeCachedTaxonomy(fallback);
    return fallback;
  }

  writeCachedTaxonomy(result);
  return result;
}

function uniqueOptions(items: TaxonomyOption[]): TaxonomyOption[] {
  const seen = new Set<string>();
  const result: TaxonomyOption[] = [];

  for (const item of items) {
    const slug = normalizeSlug(item.slug || item.name);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    result.push({ name: decodeUnicode(item.name), slug });
  }

  return result;
}

function sortOptions(items: TaxonomyOption[]): TaxonomyOption[] {
  return [...items].sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

function readCachedTaxonomy(): { categories: TaxonomyOption[]; countries: TaxonomyOption[] } | null {
  const parsed = readRuntimeCache<{ categories?: TaxonomyOption[]; countries?: TaxonomyOption[] }>(
    TAXONOMY_CACHE_KEY,
    12 * 60 * 60 * 1000
  );
  if (!parsed) return null;
  if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.countries)) return null;
  return {
    categories: uniqueOptions(parsed.categories),
    countries: uniqueOptions(parsed.countries)
  };
}

function writeCachedTaxonomy(value: { categories: TaxonomyOption[]; countries: TaxonomyOption[] }) {
  writeRuntimeCache(TAXONOMY_CACHE_KEY, {
    categories: value.categories,
    countries: value.countries
  });
}

function parseExternalScore(rawValue: unknown): {
  id?: string;
  type?: "movie" | "tv";
  season?: number;
  vote_average?: number;
  vote_count?: number;
} | undefined {
  if (!rawValue || typeof rawValue !== "object") return undefined;
  const raw = rawValue as Record<string, unknown>;
  return {
    id: typeof raw.id === "string" || typeof raw.id === "number" ? String(raw.id) : undefined,
    type: raw.type === "movie" || raw.type === "tv" ? raw.type : undefined,
    season: raw.season ? Number(raw.season) : undefined,
    vote_average: raw.vote_average ? Number(raw.vote_average) : undefined,
    vote_count: raw.vote_count ? Number(raw.vote_count) : undefined,
  };
}

export function getPosterUrl(movie: Movie): string {
  return movie.poster_url || movie.thumb_url || "";
}

// ─── TMDB Trending ────────────────────────────────────────────────────────────

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_DEV_PROXY_PREFIX = "/__cyphim_tmdb";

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

interface TmdbPersonSearchResult {
  id: number;
  name: string;
  original_name?: string;
  known_for_department?: string;
  popularity?: number;
  known_for?: TmdbMovie[];
}

interface TmdbPersonDetails {
  also_known_as?: string[];
}

interface TmdbPersonCredit extends Omit<TmdbMovie, "media_type"> {
  media_type?: "movie" | "tv";
  character?: string;
  job?: string;
  department?: string;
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

async function tmdbRequest<T>(path: string): Promise<T> {
  const token = import.meta.env.VITE_TMDB_TOKEN as string | undefined;
  if (!token) {
    throw new CyphimRuntimeError({
      kind: "config",
      code: "tmdb-token-missing",
      message: "Thiếu VITE_TMDB_TOKEN trong .env",
      recoverable: true,
      context: { service: "tmdb" },
    });
  }

  const requestHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  const fetchTmdb = async (url: string) => {
    const response = await fetch(url, {
      headers: requestHeaders,
    });

    if (!response.ok) {
      throw new CyphimRuntimeError({
        kind: "api",
        code: "tmdb-http",
        message: `TMDB API lỗi ${response.status}: ${response.statusText}`,
        context: { status: response.status, path },
      });
    }

    return response.json() as Promise<T>;
  };

  try {
    return await fetchTmdb(`${TMDB_BASE}${path}`);
  } catch (error) {
    const proxyPath = getTmdbDevProxyPath(path);
    if (!proxyPath || error instanceof CyphimRuntimeError) {
      throw error instanceof CyphimRuntimeError ? error : createTmdbNetworkError(path, error);
    }

    try {
      return await fetchTmdb(proxyPath);
    } catch (proxyError) {
      throw proxyError instanceof CyphimRuntimeError ? proxyError : createTmdbNetworkError(path, proxyError);
    }
  }
}

function createTmdbNetworkError(path: string, error: unknown): CyphimRuntimeError {
  return new CyphimRuntimeError({
    kind: "api",
    code: "tmdb-network",
    message: "Không kết nối được TMDB. Kiểm tra DNS/mạng hoặc thử làm mới bảng xếp hạng.",
    recoverable: true,
    context: {
      path,
      reason: error instanceof Error ? error.message : String(error),
    },
  });
}

function getTmdbDevProxyPath(path: string): string | null {
  const locationLike = typeof window !== "undefined"
    ? window.location
    : typeof globalThis.location !== "undefined"
      ? globalThis.location
      : null;
  const hostname = locationLike?.hostname;
  const isLocalDevHost = hostname === "127.0.0.1" || hostname === "localhost" || hostname === "tauri.localhost";
  if (!isLocalDevHost) return null;

  return `${TMDB_DEV_PROXY_PREFIX}${path.startsWith("/") ? path : `/${path}`}`;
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

  if (region) {
    params.append("with_origin_country", region);
  }

  if (rating) {
    params.append("vote_average.gte", String(rating));
  }

  if (voteCount) {
    params.append("vote_count.gte", String(voteCount));
  }

  if (year) {
    if (mediaType === "movie" || mediaType === "all") {
      params.append("primary_release_year", String(year));
    }
    if (mediaType === "tv" || mediaType === "all") {
      params.append("first_air_date_year", String(year));
    }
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

function getTmdbImageUrl(
  filePath: string | null,
  size: "w300" | "w500" | "w780" | "original" = "w780"
): string {
  if (!filePath) return "";
  return `https://image.tmdb.org/t/p/${size}${filePath}`;
}

export function getTmdbTitle(movie: TmdbMovie): string {
  return movie.title || movie.name || movie.original_title || movie.original_name || "Không có tên";
}

interface TmdbImageAsset {
  file_path: string | null;
  width?: number;
  height?: number;
  vote_average?: number;
  vote_count?: number;
}

interface TmdbImageResponse {
  backdrops?: TmdbImageAsset[];
  posters?: TmdbImageAsset[];
}

export interface MovieGalleryImage {
  url: string;
  width?: number;
  height?: number;
  type: "backdrop" | "poster";
  source: "tmdb" | "ophim";
}

export interface MovieGallery {
  heroImage?: MovieGalleryImage;
  backdrops: MovieGalleryImage[];
  posters: MovieGalleryImage[];
  images: MovieGalleryImage[];
}

function uniqueGalleryImages(images: MovieGalleryImage[]): MovieGalleryImage[] {
  const seen = new Set<string>();
  const result: MovieGalleryImage[] = [];

  for (const image of images) {
    if (!image.url || seen.has(image.url)) continue;
    seen.add(image.url);
    result.push(image);
  }

  return result;
}

function buildFallbackMovieGallery(movie: Movie): MovieGallery {
  const posters = uniqueGalleryImages(
    [movie.poster_url, movie.thumb_url]
      .filter(Boolean)
      .map((url, index) => ({
        url: String(url),
        type: "poster" as const,
        source: "ophim" as const,
        width: index === 0 ? 500 : 300,
      }))
  );

  const backdrops = uniqueGalleryImages(
    [movie.thumb_url, movie.poster_url]
      .filter(Boolean)
      .map((url, index) => ({
        url: String(url),
        type: "backdrop" as const,
        source: "ophim" as const,
        width: index === 0 ? 780 : 500,
      }))
  );

  const images = uniqueGalleryImages([...backdrops, ...posters]);

  return {
    heroImage: backdrops[0] || posters[0],
    backdrops,
    posters,
    images,
  };
}

function cacheGalleryKey(mediaType: "movie" | "tv", tmdbId: string | number): string {
  return `${TMDB_IMAGE_GALLERY_CACHE_PREFIX}${mediaType}_${tmdbId}`;
}

export async function getMovieGallery(movie: Movie): Promise<MovieGallery> {
  const fallbackGallery = buildFallbackMovieGallery(movie);
  const tmdbId = movie.tmdb?.id;
  const mediaType = movie.tmdb?.type;

  if (!tmdbId || (mediaType !== "movie" && mediaType !== "tv")) {
    return fallbackGallery;
  }

  const cacheKey = cacheGalleryKey(mediaType, tmdbId);
  const cached = readRuntimeCache<MovieGallery>(cacheKey, 24 * 60 * 60 * 1000);
  if (cached) return cached;

  try {
    const payload = await tmdbRequest<TmdbImageResponse>(`/${mediaType}/${tmdbId}/images`);

    const backdrops = uniqueGalleryImages(
      [...(payload.backdrops ?? [])]
        .sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0) || (b.width ?? 0) - (a.width ?? 0))
        .slice(0, 8)
        .map((image) => ({
          url: getTmdbImageUrl(image.file_path, "w780"),
          width: image.width,
          height: image.height,
          type: "backdrop" as const,
          source: "tmdb" as const,
        }))
    );

    const posters = uniqueGalleryImages(
      [...(payload.posters ?? [])]
        .sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0) || (b.height ?? 0) - (a.height ?? 0))
        .slice(0, 6)
        .map((image) => ({
          url: getTmdbImageUrl(image.file_path, "w500"),
          width: image.width,
          height: image.height,
          type: "poster" as const,
          source: "tmdb" as const,
        }))
    );

    const mergedBackdrops = uniqueGalleryImages([...backdrops, ...fallbackGallery.backdrops]);
    const mergedPosters = uniqueGalleryImages([...posters, ...fallbackGallery.posters]);
    const gallery: MovieGallery = {
      heroImage: mergedBackdrops[0] || mergedPosters[0] || fallbackGallery.heroImage,
      backdrops: mergedBackdrops,
      posters: mergedPosters,
      images: uniqueGalleryImages([...mergedBackdrops, ...mergedPosters]).slice(0, 12),
    };

    writeRuntimeCache(cacheKey, gallery);
    return gallery;
  } catch {
    return fallbackGallery;
  }
}
