import type { CatalogBrowseFilters, CatalogListType, TaxonomyOption } from "../../types/phimapi";
import type { Movie, PaginatedResponse } from "../../types/movie";
import { decodeUnicode } from "../text";
import { requestPhimApi } from "./http";
import { parsePhimApiList } from "./parsers";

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

function appendBrowseFilters(params: URLSearchParams, filters?: CatalogBrowseFilters): URLSearchParams {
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

export async function getNewMovies(page: number): Promise<PaginatedResponse<Movie>> {
  const payload = await requestPhimApi<Record<string, unknown>>(`/danh-sach/phim-moi-cap-nhat?page=${page}`);
  return parsePhimApiList(payload, page);
}

export async function getCatalogMovies(
  listType: CatalogListType,
  page: number,
  filters?: CatalogBrowseFilters
): Promise<PaginatedResponse<Movie>> {
  const params = appendBrowseFilters(new URLSearchParams({ page: String(page) }), filters);
  const path = `/v1/api/danh-sach/${listType}?${params.toString()}`;
  const payload = await requestPhimApi<Record<string, unknown>>(path);
  return parsePhimApiList(payload, page);
}

export async function getHomeLatestMovies(): Promise<Movie[]> {
  return (await getNewMovies(1)).items ?? [];
}

export async function getCategoryMovies(
  type: "the-loai" | "quoc-gia",
  slug: string,
  page: number,
  filters?: CatalogBrowseFilters
): Promise<PaginatedResponse<Movie>> {
  const params = appendBrowseFilters(new URLSearchParams({ page: String(page) }), filters);
  const path = `/v1/api/${type}/${slug}?${params.toString()}`;
  const payload = await requestPhimApi<Record<string, unknown>>(path);
  return parsePhimApiList(payload, page);
}

export async function getTaxonomyOptions(): Promise<{ categories: TaxonomyOption[]; countries: TaxonomyOption[] }> {
  const [categoryPayload, countryPayload] = await Promise.all([
    requestPhimApi<Record<string, unknown>>("/the-loai"),
    requestPhimApi<Record<string, unknown>>("/quoc-gia"),
  ]);
  const categories = ((categoryPayload.data as Record<string, unknown> | undefined)?.items ?? []) as TaxonomyOption[];
  const countries = ((countryPayload.data as Record<string, unknown> | undefined)?.items ?? []) as TaxonomyOption[];
  return {
    categories: sortOptions(uniqueOptions(categories)),
    countries: sortOptions(uniqueOptions(countries)),
  };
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
