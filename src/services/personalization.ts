import type {
  CatalogDefaultListType,
  CatalogDefaultSortField,
  CatalogDefaultSortType,
  HomePreviewDensity,
  HomeSpotlightSource,
} from "../types/movie";

export const CATALOG_LIST_TYPE_LABELS: Record<CatalogDefaultListType, string> = {
  "phim-moi-cap-nhat": "Mới cập nhật",
  "phim-bo": "Phim bộ",
  "phim-le": "Phim lẻ",
  "hoat-hinh": "Hoạt hình",
  "tv-shows": "TV Shows",
  "subteam": "Subteam",
};

export function getHomePreviewLimit(isAndroidCompact: boolean, density: HomePreviewDensity): number {
  if (density === "compact") {
    return isAndroidCompact ? 3 : 4;
  }
  return isAndroidCompact ? 4 : 6;
}

export function pickHomeSpotlightSource(
  preferredSource: HomeSpotlightSource,
  continueCount: number,
  favoriteCount: number
): HomeSpotlightSource | null {
  if (preferredSource === "continue") {
    if (continueCount > 0) return "continue";
    if (favoriteCount > 0) return "favorites";
    return null;
  }

  if (favoriteCount > 0) return "favorites";
  if (continueCount > 0) return "continue";
  return null;
}

export function buildCatalogBrowseHref(preferences: {
  listType: CatalogDefaultListType;
  sortField: CatalogDefaultSortField;
  sortType: CatalogDefaultSortType;
  country?: string;
  category?: string;
}): string {
  const params = new URLSearchParams();
  params.set("sort_field", preferences.sortField);
  params.set("sort_type", preferences.sortType);
  if (preferences.country) params.set("country", preferences.country);
  if (preferences.category) params.set("category", preferences.category);
  const query = params.toString();
  return query ? `/danh-sach/${preferences.listType}?${query}` : `/danh-sach/${preferences.listType}`;
}
