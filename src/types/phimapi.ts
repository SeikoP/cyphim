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
export interface MoviePerson {
  name: string;
  tmdbId?: number;
  profileUrl?: string;
  character?: string;
  job?: string;
  department?: string;
}
export interface MovieKeyword { name: string; nameVn: string; }
export interface PhimApiMovieImage { type: "backdrop" | "poster"; url: string; }
