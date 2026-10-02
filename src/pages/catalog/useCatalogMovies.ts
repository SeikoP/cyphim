import { useEffect, useState } from "react";
import { filterAndroidDiscoverySearchResults } from "../../lib/android-discovery-search";
import { readRuntimeCache, writeRuntimeCache } from "../../runtime/cache/runtime-cache";
import { getCatalogMovies, getCategoryMovies, searchMoviePage } from "../../services/phimapi/catalog";
import { isLikelyPersonQuery, searchMovies } from "../../services/phimapi/search";
import type { Movie, PaginatedResponse } from "../../types/movie";
import type { CatalogBrowseFilters, CatalogListType } from "../../types/phimapi";

interface CatalogMoviesOptions {
  keyword?: string;
  page: number;
  filters?: CatalogBrowseFilters & { limit?: number };
  listType?: CatalogListType;
  browseSourceKey?: string;
  actor?: string;
  actorId?: number;
  actorAwareSearch?: boolean;
  enabled?: boolean;
}

interface CatalogMoviesState {
  movies: Movie[];
  loading: boolean;
  error: string;
  totalPages: number;
}

const CATALOG_CACHE_TTL = 5 * 60 * 1000;

function catalogCacheKey(options: CatalogMoviesOptions): string {
  const { keyword = "", page, filters = {}, listType = "phim-moi-cap-nhat", browseSourceKey = "catalog", actor = "", actorId, actorAwareSearch = false } = options;
  return `phimapi_catalog_v1_${JSON.stringify([
    keyword.trim(), page, listType, browseSourceKey, actor.trim(), actorId ?? "", actorAwareSearch,
    filters.category || "", filters.country || "", filters.year || "",
    filters.sortField || "", filters.sortType || "", filters.language || "", filters.limit || "",
  ])}`;
}

async function loadMovies({ keyword = "", page, filters = {}, listType = "phim-moi-cap-nhat",
  browseSourceKey = "catalog", actor = "", actorId, actorAwareSearch = false }: CatalogMoviesOptions): Promise<PaginatedResponse<Movie>> {
  if (keyword.trim() && actor.trim()) {
    const actorSearchOptions = actorId ? { mode: "actor" as const, personId: actorId } : { mode: "actor" as const };
    const result = filterAndroidDiscoverySearchResults(await searchMovies(keyword.trim(), actorSearchOptions), {
      listType, page, actor, sortField: filters.sortField ?? "modified.time", sortType: filters.sortType ?? "desc",
      year: String(filters.year ?? ""), category: filters.category ?? "", country: filters.country ?? "",
      // Actor enrichment is a local result set; PhimAPI search has no actor parameter.
      ignoreBrowseFilters: true,
    });
    return { items: result.items, pagination: { currentPage: page, totalPages: result.totalPages } };
  }
  if (keyword.trim() && actorAwareSearch && isLikelyPersonQuery(keyword)) {
    const results = await Promise.resolve(searchMovies(keyword.trim())).catch(() => []);
    const hasActorMatches = Array.isArray(results) && results.some((movie) => movie.searchMatchKind === "actor");
    if (hasActorMatches) {
      const result = filterAndroidDiscoverySearchResults(results, {
        listType, page, actor: keyword.trim(), sortField: filters.sortField ?? "modified.time", sortType: filters.sortType ?? "desc",
        year: String(filters.year ?? ""), category: filters.category ?? "", country: filters.country ?? "",
        ignoreBrowseFilters: true,
      });
      return { items: result.items, pagination: { currentPage: page, totalPages: result.totalPages } };
    }
  }
  if (keyword.trim()) return searchMoviePage(keyword.trim(), page, filters);
  const browseFilters = { ...filters };
  if (browseSourceKey.startsWith("category:")) {
    delete browseFilters.category;
    return getCategoryMovies("the-loai", browseSourceKey.slice(9), page, browseFilters);
  }
  if (browseSourceKey.startsWith("country:")) {
    delete browseFilters.country;
    return getCategoryMovies("quoc-gia", browseSourceKey.slice(8), page, browseFilters);
  }
  return getCatalogMovies(listType, page, filters);
}

export function useCatalogMovies({ keyword = "", page, filters = {}, listType = "phim-moi-cap-nhat",
  browseSourceKey = "catalog", actor = "", actorId, actorAwareSearch = false, enabled = true }: CatalogMoviesOptions) {
  const [state, setState] = useState<CatalogMoviesState>({ movies: [], loading: enabled, error: "", totalPages: 1 });
  const { category, country, year, sortField, sortType, language, limit } = filters;
  useEffect(() => {
    let cancelled = false;
    if (!enabled) {
      setState({ movies: [], loading: false, error: "", totalPages: 1 });
      return;
    }
    const options = { keyword, page, listType, browseSourceKey, actor, actorId, actorAwareSearch,
      filters: { category, country, year, sortField, sortType, language, limit } };
    const key = catalogCacheKey(options);
    const cached = readRuntimeCache<Omit<CatalogMoviesState, "loading" | "error">>(key, CATALOG_CACHE_TTL);
    if (cached) {
      setState({ ...cached, loading: false, error: "" });
      return;
    }
    setState({ movies: [], loading: true, error: "", totalPages: 1 });
    loadMovies(options)
      .then((payload) => {
        if (cancelled) return;
        const next = { movies: payload.items ?? [], totalPages: Math.max(1, payload.pagination?.totalPages ?? page) };
        writeRuntimeCache(key, next);
        setState({ ...next, loading: false, error: "" });
      })
      .catch((error: unknown) => {
        if (!cancelled) setState({ movies: [], loading: false, totalPages: 1,
          error: error instanceof Error ? error.message : "Không thể tải danh sách phim." });
      });
    return () => { cancelled = true; };
  }, [keyword, page, listType, browseSourceKey, actor, actorId, actorAwareSearch, enabled, category, country, year, sortField, sortType, language, limit]);
  return state;
}
