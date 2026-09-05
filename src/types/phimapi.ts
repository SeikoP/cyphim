export type CatalogListType = "phim-moi-cap-nhat" | "phim-bo" | "phim-le" | "hoat-hinh" | "tv-shows" | "subteam";
export type CatalogSortField = "modified.time" | "_id" | "year";
export type CatalogSortType = "asc" | "desc";
export type CatalogLanguage = "vietsub" | "thuyet-minh" | "long-tieng";
export interface CatalogBrowseFilters {
  sortField?: CatalogSortField;
  sortType?: CatalogSortType;
  year?: number | string;
  country?: string;
  category?: string;
  language?: CatalogLanguage;
}
export interface TaxonomyOption { name: string; slug: string; }
