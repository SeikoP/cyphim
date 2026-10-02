import type { CatalogBrowseFilters } from "../../types/phimapi";
import { useCatalogMovies } from "../catalog/useCatalogMovies";

export function useMovieSearch(keyword: string, page: number,
  filters?: CatalogBrowseFilters & { limit?: number }, enabled = true, actor = "", actorId?: number) {
  return useCatalogMovies({ keyword, page, filters, actor, actorId, enabled: enabled && Boolean(keyword.trim()) });
}
