export interface Movie {
  _id?: string;
  slug: string;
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
}

export interface EpisodeItem {
  name: string;
  slug?: string;
  filename?: string;
  link_embed?: string;
  embed?: string;
  m3u8?: string;
  link_m3u8?: string;
}

export interface MovieDetail {
  movie: Movie;
  episodes: Array<{
    server_name?: string;
    server_data?: EpisodeItem[];
    items?: EpisodeItem[];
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
export type Theme = 'light' | 'dark' | 'auto';

export interface UserSettings {
  user_id: string;
  quality: VideoQuality;
  language: string;
  subtitle_lang: string; // ISO 639-1: 'vi', 'en', 'off'
  autoplay: boolean;
  theme: Theme;
  volume: number; // 0-100
  updated_at?: string;
}

export interface Watchlist {
  id: string;
  user_id?: string;
  name: string;
  description?: string;
  is_private?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface WatchlistItem {
  id: string;
  watchlist_id: string;
  movie_slug: string;
  movie_name: string;
  poster_url?: string;
  origin_name?: string;
  added_at?: string;
}

export interface NotificationPrefs {
  user_id: string;
  new_episodes: boolean;
  trending_picks: boolean;
  email_digest: boolean;
  push_enabled: boolean;
  updated_at?: string;
}
