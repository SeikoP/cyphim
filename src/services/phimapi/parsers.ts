import { normalizeEpisodeKey } from "../../lib/episode-identity";
import { resolveCanonicalMovieKey } from "../../lib/movie-identity";
import type { Movie, MovieDetail, MovieSourceId, PaginatedResponse } from "../../types/movie";
import type { MovieKeyword, MoviePerson, PhimApiMovieImage } from "../../types/phimapi";
import { decodeUnicode, normalizeDescription } from "../text";

const MOVIE_SOURCE_LABELS: Record<MovieSourceId, string> = {
  phimapi: "PhimAPI",
  nguonc: "NguonC",
};

function phimApiImageUrl(path: string, cdnBase = "https://phimimg.com"): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const clean = path.replace(/^\/+/, "");
  return `${cdnBase.replace(/\/+$/, "")}/${clean}`;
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

function parseMovieType(value: unknown): Movie["type"] {
  return typeof value === "string" && ["single", "series", "hoathinh", "tvshows"].includes(value)
    ? value as Movie["type"]
    : undefined;
}

function parseNumber(value: unknown): number | undefined {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function responseData(payload: Record<string, unknown>): Record<string, unknown> {
  return (payload.data || payload) as Record<string, unknown>;
}

function sizeBase(value: unknown, key: string): string {
  if (!value || typeof value !== "object") return "";
  const base = (value as Record<string, unknown>)[key];
  return typeof base === "string" ? base : "";
}

function joinImageBase(base: string, path: unknown): string {
  if (!base || typeof path !== "string" || !path) return "";
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export function parsePhimApiPeople(payload: Record<string, unknown>): MoviePerson[] {
  const data = responseData(payload);
  const base = sizeBase(data.profile_sizes, "w185") || sizeBase(data.profile_sizes, "original");
  const people = Array.isArray(data.peoples) ? data.peoples : Array.isArray(data.people) ? data.people : [];
  return people.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const raw = value as Record<string, unknown>;
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name) return [];
    const rawTmdbId = raw.id ?? raw.tmdb_id;
    const tmdbId = typeof rawTmdbId === "number"
      ? rawTmdbId
      : typeof rawTmdbId === "string" && /^\d+$/.test(rawTmdbId.trim())
        ? Number(rawTmdbId)
        : undefined;
    return [{
      name,
      tmdbId,
      profileUrl: joinImageBase(base, raw.profile_path),
      character: typeof raw.character === "string" ? raw.character : undefined,
      job: typeof raw.job === "string" ? raw.job : undefined,
      department: typeof raw.department === "string" ? raw.department : typeof raw.known_for_department === "string" ? raw.known_for_department : undefined,
    }];
  });
}

export function parsePhimApiKeywords(payload: Record<string, unknown>): MovieKeyword[] {
  const data = responseData(payload);
  const keywords = Array.isArray(data.keywords) ? data.keywords : [];
  return keywords.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const raw = value as Record<string, unknown>;
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!name) return [];
    return [{ name, nameVn: typeof raw.name_vn === "string" && raw.name_vn.trim() ? raw.name_vn.trim() : name }];
  });
}

export function parsePhimApiImages(payload: Record<string, unknown>): PhimApiMovieImage[] {
  const data = responseData(payload);
  const sizes = data.image_sizes as Record<string, unknown> | undefined;
  const images = Array.isArray(data.images) ? data.images : [];
  const seen = new Set<string>();
  return images.flatMap((value) => {
    if (!value || typeof value !== "object") return [];
    const raw = value as Record<string, unknown>;
    const type = raw.type === "backdrop" || raw.type === "poster" ? raw.type : undefined;
    const base = type ? sizeBase(sizes?.[type], type === "backdrop" ? "w1280" : "w500") : "";
    const url = joinImageBase(base, raw.file_path);
    if (!type || !url || seen.has(url)) return [];
    seen.add(url);
    return [{ type, url }];
  });
}

function normalizeEpisodes(
  rawEpisodes: unknown,
  source?: { id: MovieSourceId; label: string; movieSlug: string }
): MovieDetail["episodes"] {
  if (!Array.isArray(rawEpisodes)) return [];

  return rawEpisodes.map((server) => {
    const s = server as { server_name?: string; items?: unknown[]; server_data?: unknown[] };
    const items = Array.isArray(s.server_data) ? s.server_data : Array.isArray(s.items) ? s.items : [];
    const sourceServerName = s.server_name;
    return {
      server_name: source ? `${source.label} · ${sourceServerName || "Server"}` : sourceServerName,
      source: source?.id,
      sourceLabel: source?.label,
      sourceServerName,
      items: items.map((item) => {
        const episode = item as { name?: string; slug?: string; filename?: string; embed?: string; m3u8?: string; link_embed?: string; link_m3u8?: string };
        const name = episode.name || "Tập";
        const slug = episode.slug;
        return {
          name,
          slug,
          filename: episode.filename,
          link_embed: episode.link_embed || episode.embed,
          link_m3u8: episode.link_m3u8 || episode.m3u8 || "",
          source: source?.id,
          sourceLabel: source?.label,
          sourceSlug: source?.movieSlug,
          sourceServerName,
          episodeKey: normalizeEpisodeKey(name, slug),
        };
      })
    };
  });
}

function parseExternalScore(rawValue: unknown): {
  id?: string;
  type?: "movie" | "tv";
  season?: number;
  vote_average?: number;
  vote_count?: number;
} | undefined {
  if (!rawValue || typeof rawValue !== "object") return undefined;
  const raw = rawValue as Record<string, unknown>;
  return {
    id: typeof raw.id === "string" || typeof raw.id === "number" ? String(raw.id) : undefined,
    type: raw.type === "movie" || raw.type === "tv" ? raw.type : undefined,
    season: parseNumber(raw.season),
    vote_average: parseNumber(raw.vote_average),
    vote_count: parseNumber(raw.vote_count),
  };
}

export function parsePhimApiList(payload: Record<string, unknown>, page: number): PaginatedResponse<Movie> {
  const data = responseData(payload);
  const cdnBase = String(data.APP_DOMAIN_CDN_IMAGE || "https://phimimg.com");
  const rawItems = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
  const p = ((data.params as Record<string, unknown> | undefined)?.pagination ?? data.pagination) as
    | { totalItems?: number; totalItemsPerPage?: number; currentPage?: number }
    | undefined;
  const totalItems = p?.totalItems ?? 0;
  const perPage = p?.totalItemsPerPage ?? 24;
  const totalPages = perPage > 0 ? Math.ceil(totalItems / perPage) : page;
  const currentPage = p?.currentPage ?? page;

  const movies: Movie[] = rawItems.map((item) => {
    const tmdb = parseExternalScore(item.tmdb);
    const imdb = parseExternalScore(item.imdb);
    const year = item.year ? Number(item.year) : undefined;
    const slug = String(item.slug ?? "");
    const name = decodeUnicode(String(item.name ?? ""));
    const originName = String(item.origin_name ?? "");

    return {
      _id: typeof item._id === "string" || typeof item._id === "number" ? String(item._id) : undefined,
      type: parseMovieType(item.type),
      slug,
      canonicalMovieKey: resolveCanonicalMovieKey({
        tmdbId: tmdb?.id,
        imdbId: imdb?.id,
        originName,
        name,
        year,
        slug,
      }) || undefined,
      name,
      origin_name: originName,
      thumb_url: phimApiImageUrl(String(item.thumb_url ?? ""), cdnBase),
      poster_url: phimApiImageUrl(String(item.poster_url ?? ""), cdnBase),
      year,
      quality: String(item.quality ?? ""),
      lang: String(item.lang ?? ""),
      time: String(item.time ?? ""),
      episode_current: String(item.episode_current ?? ""),
      total_episodes: parseNumber(item.episode_total),
      status: typeof item.status === "string" ? item.status : undefined,
      alternative_names: normalizeStringList(item.alternative_names),
      trailer_url: typeof item.trailer_url === "string" ? item.trailer_url : undefined,
      view: parseNumber(item.view),
      chieurap: typeof item.chieurap === "boolean" ? item.chieurap : undefined,
      category: Array.isArray(item.category) ? (item.category as Movie["category"]) : [],
      country: Array.isArray(item.country) ? (item.country as Movie["country"]) : [],
      tmdb,
      imdb: imdb
        ? {
            id: imdb.id,
            vote_average: imdb.vote_average,
            vote_count: imdb.vote_count,
          }
        : undefined,
    };
  });

  return { items: movies, pagination: { currentPage, totalPages } };
}

export function parsePhimApiDetail(payload: Record<string, unknown>, sourceId?: MovieSourceId): MovieDetail {
  const data = responseData(payload);
  const raw = ((data.item || data.movie) ?? {}) as Record<string, unknown>;
  const category = Array.isArray(raw.category) ? (raw.category as Movie["category"]) : [];
  const country = Array.isArray(raw.country) ? (raw.country as Movie["country"]) : [];
  const slug = String(raw.slug ?? "");
  const sourceLabel = sourceId ? MOVIE_SOURCE_LABELS[sourceId] : undefined;
  const episodes = normalizeEpisodes(
    raw.episodes ?? data.episodes ?? payload.episodes,
    sourceId && sourceLabel ? { id: sourceId, label: sourceLabel, movieSlug: slug } : undefined
  );
  const parsedTmdb = parseExternalScore(raw.tmdb);
  const parsedImdb = parseExternalScore(raw.imdb);
  const name = decodeUnicode(String(raw.name ?? ""));
  const originName = String(raw.origin_name ?? "");
  const year = raw.year ? Number(raw.year) : undefined;

  return {
    movie: {
      _id: typeof raw._id === "string" || typeof raw._id === "number" ? String(raw._id) : undefined,
      type: parseMovieType(raw.type),
      slug,
      canonicalMovieKey: resolveCanonicalMovieKey({
        tmdbId: parsedTmdb?.id,
        imdbId: parsedImdb?.id,
        originName,
        name,
        year,
        slug,
      }) || undefined,
      name,
      origin_name: originName,
      content: normalizeDescription(String((raw.content ?? raw.description) ?? "")),
      thumb_url: phimApiImageUrl(String(raw.thumb_url ?? "")),
      poster_url: phimApiImageUrl(String(raw.poster_url ?? "")),
      year,
      quality: String(raw.quality ?? ""),
      lang: String(raw.lang ?? ""),
      time: String(raw.time ?? ""),
      episode_current: String(raw.episode_current ?? ""),
      total_episodes: parseNumber(raw.episode_total),
      status: typeof raw.status === "string" ? raw.status : undefined,
      alternative_names: normalizeStringList(raw.alternative_names),
      trailer_url: typeof raw.trailer_url === "string" ? raw.trailer_url : undefined,
      view: parseNumber(raw.view),
      chieurap: typeof raw.chieurap === "boolean" ? raw.chieurap : undefined,
      director: normalizeStringList(raw.director),
      actor: normalizeStringList(raw.actor ?? raw.casts),
      category,
      country,
      tmdb: parsedTmdb,
      imdb: parsedImdb
        ? {
            id: parsedImdb.id,
            vote_average: parsedImdb.vote_average,
            vote_count: parsedImdb.vote_count,
          }
        : undefined,
      source: sourceId,
      sourceLabel,
      sourceRefs: sourceId && slug ? { [sourceId]: { slug } } : undefined,
    },
    episodes,
  };
}
