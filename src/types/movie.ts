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
