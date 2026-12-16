export type MovieSourceId = "phimapi" | "nguonc";
export type MovieType = "single" | "series" | "hoathinh" | "tvshows";

export interface Movie {
  _id?: string;
  type?: MovieType;
  slug: string;
  canonicalMovieKey?: string;
  name: string;
  origin_name?: string;
  original_name?: string;
  poster_url?: string;
  thumb_url?: string;
  year?: number;
  quality?: string;
  lang?: string;
  time?: string;
  current_episode?: string;
  episode_current?: string;
  total_episodes?: number;
  status?: string;
  alternative_names?: string[];
  trailer_url?: string;
  view?: number;
  chieurap?: boolean;
  description?: string;
  category?: Array<{ id?: string; name: string; slug: string }>;
  country?: Array<{ id?: string; name: string; slug: string }>;
  director?: string[] | string;
  casts?: string[] | string;
  actor?: string[];
  content?: string;
  episodes?: Array<{
    server_name?: string;
    server_data?: EpisodeItem[];
    items?: EpisodeItem[];
  }>;
  tmdb?: {
    id?: string | number;
    type?: "movie" | "tv";
    season?: number;
    vote_average?: number;
    vote_count?: number;
  };
  imdb?: {
    id?: string;
    vote_average?: number;
    vote_count?: number;
  };
  source?: MovieSourceId;
  sourceLabel?: string;
  sourceRefs?: Partial<Record<MovieSourceId, { slug: string }>>;
  searchMatchKind?: "title" | "actor" | "keyword";
  searchMatchedPerson?: string;
}

export interface EpisodeItem {
  name: string;
  slug?: string;
  filename?: string;
  link_embed?: string;
  embed?: string;
  m3u8?: string;
  link_m3u8?: string;
  source?: MovieSourceId;
  sourceLabel?: string;
  sourceSlug?: string;
  sourceServerName?: string;
  episodeKey?: string;
}

export interface MovieDetail {
  movie: Movie;
  episodes: Array<{
    server_name?: string;
    server_data?: EpisodeItem[];
    items?: EpisodeItem[];
    source?: MovieSourceId;
    sourceLabel?: string;
    sourceServerName?: string;
    isAutoMerged?: boolean;
  }>;
}

export interface PaginatedResponse<T> {
  status?: string;
  msg?: string;
  data?: {
    items: T[];
    params?: Record<string, unknown>;
    pagination?: {
      totalItems?: number;
      totalItemsPerPage?: number;
      currentPage?: number;
      totalPages?: number;
    };
  };
  items?: T[];
  pagination?: {
    currentPage: number;
    totalPages: number;
    totalItems?: number;
  };
}

export type VideoQuality = 'auto' | '360p' | '480p' | '720p' | '1080p' | '2160p';
export type Theme = 'dark';
export type AppTone = 'ember' | 'gold' | 'ocean' | 'jade' | 'violet' | 'wine' | 'mono';
export type ResumeBehavior = 'auto' | 'restart';
export type AutoplayCountdownSeconds = 5 | 10 | 15;
export type HomeSpotlightSource = 'continue' | 'favorites';
export type HomePreviewDensity = 'compact' | 'comfortable';
export type CatalogDefaultListType =
  | 'phim-moi-cap-nhat'
  | 'phim-bo'
  | 'phim-le'
  | 'hoat-hinh'
  | 'tv-shows'
  | 'subteam';
export type CatalogDefaultSortField = 'modified.time' | '_id' | 'year';
export type CatalogDefaultSortType = 'asc' | 'desc';

export interface UserSettings {
  user_id: string;
  quality: VideoQuality;
  language: string;
  subtitle_lang: string; // ISO 639-1: 'vi', 'en', 'off'
  autoplay: boolean;
  resume_behavior: ResumeBehavior;
  autoplay_countdown_seconds: AutoplayCountdownSeconds;
  theme: Theme;
  app_tone: AppTone;
  volume: number; // 0-100
  home_spotlight_source: HomeSpotlightSource;
  home_preview_density: HomePreviewDensity;
  catalog_default_list_type: CatalogDefaultListType;
  catalog_default_sort_field: CatalogDefaultSortField;
  catalog_default_sort_type: CatalogDefaultSortType;
  catalog_default_country: string;
  catalog_default_category: string;
  updated_at?: string;
}

export interface Watchlist {
  id: string;
  user_id?: string;
  name: string;
  description?: string;
  is_private?: boolean;
  icon?: string;
  accent?: string;
  sort_order?: number;
  list_type?: "system" | "custom";
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface WatchlistItem {
  id: string;
  watchlist_id: string;
  movie_slug: string;
  movie_name: string;
  poster_url?: string;
  thumb_url?: string;
  origin_name?: string;
  current_episode?: string;
  episode_current?: string;
  year?: number;
  added_at?: string;
  saved_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
  sort_order?: number;
  note?: string;
}

export interface NotificationPrefs {
  user_id: string;
  new_episodes: boolean;
  trending_picks: boolean;
  email_digest: boolean;
  push_enabled: boolean;
  updated_at?: string;
}

export interface SharedFavoriteMovie {
  movieSlug: string;
  movieName: string;
  originName?: string;
  posterUrl?: string;
  thumbUrl?: string;
  currentEpisode?: string;
  episodeCurrent?: string;
  favoriteCount: number;
  latestFavoritedAt?: string;
}
