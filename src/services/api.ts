import type { Movie, MovieDetail, PaginatedResponse } from "../types/movie";
import { getRequiredEnv } from "../lib/env";

const API_BASE = getRequiredEnv("VITE_API_BASE_URL").replace(/\/+$/, "");

export interface TaxonomyOption {
  name: string;
  slug: string;
}

const TAXONOMY_CACHE_KEY = "taxonomy_options_v2";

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

function toAbsoluteUrl(path: string) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${API_BASE}${path.startsWith("/") ? "" : "/"}${path}`;
}

export function decodeUnicode(str: string): string {
  if (!str) return "";
  return str.replace(/\\u([\dA-Fa-f]{4})/g, (_match, group: string) => String.fromCharCode(parseInt(group, 16)));
}

async function requestJson<T>(path: string): Promise<T> {
  const url = toAbsoluteUrl(path);
  const response = await fetch(url, {
    headers: {
      Accept: "application/json"
    }
  });

  const bodyText = await response.text();

  if (!response.ok) {
    throw new Error(`API error ${response.status}: ${response.statusText}`);
  }

  const contentType = response.headers.get("content-type") || "";
  const looksLikeHtml = /^\s*</.test(bodyText);

  if (looksLikeHtml || !contentType.toLowerCase().includes("json")) {
    throw new Error(
      `API trả về dữ liệu không phải JSON (${url}). Hãy cấu hình VITE_API_BASE_URL trỏ tới backend API thật (ví dụ https://your-domain.com/api).`
    );
  }

  try {
    return JSON.parse(bodyText) as T;
  } catch {
    throw new Error(`Không parse được JSON từ API (${url}).`);
  }
}

function pickItems<T>(payload: PaginatedResponse<T>): T[] {
  if (payload.data?.items) return payload.data.items;
  if (payload.items) return payload.items;
  return [];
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

function normalizeCategoryAndCountry(rawCategory: unknown): { category: Movie["category"]; country: Movie["country"] } {
  if (!rawCategory || typeof rawCategory !== "object") {
    return { category: [], country: [] };
  }

  const entries = Object.values(rawCategory as Record<string, { group?: { name?: string }; list?: Array<{ id?: string; name?: string }> }>);
  const categoryGroup = entries.find((entry) => (entry.group?.name || "").toLowerCase().includes("thể loại"));
  const countryGroup = entries.find((entry) => (entry.group?.name || "").toLowerCase().includes("quốc gia"));

  const category = (categoryGroup?.list || []).map((item) => ({
    id: item.id,
    name: item.name || "",
    slug: normalizeSlug(item.name || "")
  }));

  const country = (countryGroup?.list || []).map((item) => ({
    id: item.id,
    name: item.name || "",
    slug: normalizeSlug(item.name || "")
  }));

  return { category, country };
}

function normalizeEpisodes(rawEpisodes: unknown): MovieDetail["episodes"] {
  if (!Array.isArray(rawEpisodes)) return [];

  return rawEpisodes.map((server) => {
    const items = Array.isArray((server as { items?: unknown }).items) ? (server as { items: unknown[] }).items : [];
    return {
      server_name: (server as { server_name?: string }).server_name,
      items: items.map((item) => {
        const episode = item as { name?: string; slug?: string; embed?: string; m3u8?: string; link_embed?: string; link_m3u8?: string };
        return {
          name: episode.name || "Tập",
          slug: episode.slug,
          link_embed: episode.link_embed || episode.embed,
          link_m3u8: episode.link_m3u8 || episode.m3u8 || ""
        };
      })
    };
  });
}

function pickPagination(payload: PaginatedResponse<Movie>, currentPage: number) {
  const current = payload.data?.pagination?.currentPage ?? payload.pagination?.currentPage ?? currentPage;
  const total = payload.data?.pagination?.totalPages ?? payload.pagination?.totalPages ?? currentPage;
  return { currentPage: current, totalPages: total };
}

export async function getNewMovies(page: number): Promise<PaginatedResponse<Movie>> {
  const payload = await requestJson<PaginatedResponse<Movie>>(`/films/phim-moi-cap-nhat?page=${page}`);
  return {
    ...payload,
    items: pickItems(payload),
    pagination: pickPagination(payload, page)
  };
}

export async function getMovieDetail(slug: string): Promise<MovieDetail> {
  const payload = await requestJson<{ status?: string; movie: Movie; episodes?: MovieDetail["episodes"] }>(`/film/${slug}`);
  const rawMovie = payload.movie || ({} as Movie);
  const { category, country } = normalizeCategoryAndCountry(rawMovie.category);
  const episodes = normalizeEpisodes(payload.episodes || rawMovie.episodes);

  return {
    movie: {
      ...rawMovie,
      origin_name: rawMovie.origin_name || rawMovie.original_name,
      name: decodeUnicode(rawMovie.name || ""),
      content: decodeUnicode(rawMovie.content || rawMovie.description || ""),
      director: normalizeStringList(rawMovie.director),
      actor: normalizeStringList(rawMovie.actor || rawMovie.casts),
      category,
      country
    },
    episodes
  };
}

export async function searchMovies(keyword: string): Promise<Movie[]> {
  const encoded = encodeURIComponent(keyword.trim());
  if (!encoded) return [];
  const payload = await requestJson<PaginatedResponse<Movie>>(`/films/search?keyword=${encoded}`);
  return pickItems(payload);
}

export async function getCategoryMovies(
  type: "the-loai" | "quoc-gia",
  slug: string,
  page: number
): Promise<PaginatedResponse<Movie>> {
  const path = type === "the-loai" ? `/films/the-loai/${slug}?page=${page}` : `/films/quoc-gia/${slug}?page=${page}`;
  const payload = await requestJson<PaginatedResponse<Movie>>(path);
  return {
    ...payload,
    items: pickItems(payload),
    pagination: pickPagination(payload, page)
  };
}

export async function getTaxonomyOptions(): Promise<{ categories: TaxonomyOption[]; countries: TaxonomyOption[] }> {
  const cached = readCachedTaxonomy();
  if (cached) return cached;

  const categoryPool: TaxonomyOption[] = [];
  const countryPool: TaxonomyOption[] = [];
  const maxPages = 3;

  for (let page = 1; page <= maxPages; page += 1) {
    let pageItems: Movie[] = [];

    try {
      const latest = await getNewMovies(page);
      pageItems = (latest.items || []).slice(0, 10);
    } catch {
      continue;
    }

    for (const movie of pageItems) {
      if (!movie.slug) continue;

      try {
        const detail = await getMovieDetail(movie.slug);
        const categories = (detail.movie.category || []).filter((item) => item.slug && item.name) as TaxonomyOption[];
        const countries = (detail.movie.country || []).filter((item) => item.slug && item.name) as TaxonomyOption[];

        categoryPool.push(...categories);
        countryPool.push(...countries);

        const uniqueCategoryCount = uniqueOptions(categoryPool).length;
        const uniqueCountryCount = uniqueOptions(countryPool).length;
        if (uniqueCategoryCount >= 15 && uniqueCountryCount >= 8) {
          break;
        }
      } catch {
        // Bỏ qua item lỗi và thử phim kế tiếp.
      }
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
  try {
    const raw = localStorage.getItem(TAXONOMY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { categories?: TaxonomyOption[]; countries?: TaxonomyOption[]; updatedAt?: number };
    if (!parsed.updatedAt || Date.now() - parsed.updatedAt > 12 * 60 * 60 * 1000) return null;
    if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.countries)) return null;
    return {
      categories: uniqueOptions(parsed.categories),
      countries: uniqueOptions(parsed.countries)
    };
  } catch {
    return null;
  }
}

function writeCachedTaxonomy(value: { categories: TaxonomyOption[]; countries: TaxonomyOption[] }) {
  try {
    localStorage.setItem(
      TAXONOMY_CACHE_KEY,
      JSON.stringify({
        categories: value.categories,
        countries: value.countries,
        updatedAt: Date.now()
      })
    );
  } catch {
    // Không chặn luồng chính nếu localStorage lỗi.
  }
}

export function getPosterUrl(movie: Movie): string {
  return movie.poster_url || movie.thumb_url || "";
}
