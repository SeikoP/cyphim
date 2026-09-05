import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import type { Movie } from "../types/movie";
import { getMovieImages } from "./phimapi/detail";
import { requestTmdb as tmdbRequest } from "./tmdb-client";

const CACHE_PREFIX = "tmdb_image_gallery_v1_";
interface TmdbImage { file_path: string | null; width?: number; height?: number; vote_average?: number; }
interface TmdbImageResponse { backdrops?: TmdbImage[]; posters?: TmdbImage[]; }
export interface MovieGalleryImage { url: string; width?: number; height?: number; type: "backdrop" | "poster"; source: "tmdb" | "phimapi"; }
export interface MovieGallery { heroImage?: MovieGalleryImage; backdrops: MovieGalleryImage[]; posters: MovieGalleryImage[]; images: MovieGalleryImage[]; }

function unique(images: MovieGalleryImage[]): MovieGalleryImage[] {
  const seen = new Set<string>();
  return images.filter((image) => image.url && !seen.has(image.url) && seen.add(image.url));
}

function fallbackGallery(movie: Movie): MovieGallery {
  const backdrops = unique([movie.thumb_url, movie.poster_url].filter(Boolean).map((url) => ({
    url: String(url), type: "backdrop" as const, source: "phimapi" as const,
  })));
  const posters = unique([movie.poster_url, movie.thumb_url].filter(Boolean).map((url) => ({
    url: String(url), type: "poster" as const, source: "phimapi" as const,
  })));
  return { heroImage: backdrops[0] || posters[0], backdrops, posters, images: unique([...backdrops, ...posters]) };
}

function tmdbImages(payload: TmdbImageResponse): MovieGalleryImage[] {
  const backdrops = (payload.backdrops ?? []).sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0))
    .slice(0, 8).map((image) => image.file_path ? ({ url: `https://image.tmdb.org/t/p/w780${image.file_path}`, width: image.width, height: image.height, type: "backdrop" as const, source: "tmdb" as const }) : null).filter(Boolean) as MovieGalleryImage[];
  const posters = (payload.posters ?? []).sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0))
    .slice(0, 6).map((image) => image.file_path ? ({ url: `https://image.tmdb.org/t/p/w500${image.file_path}`, width: image.width, height: image.height, type: "poster" as const, source: "tmdb" as const }) : null).filter(Boolean) as MovieGalleryImage[];
  return unique([...backdrops, ...posters]);
}

function phimApiImages(images: Awaited<ReturnType<typeof getMovieImages>>): MovieGalleryImage[] {
  return unique(images.map((image) => ({ ...image, source: "phimapi" as const })));
}

function mergeGallery(primary: MovieGalleryImage[], fallback: MovieGallery): MovieGallery {
  const backdrops = unique([...primary.filter((image) => image.type === "backdrop"), ...fallback.backdrops]);
  const posters = unique([...primary.filter((image) => image.type === "poster"), ...fallback.posters]);
  return { heroImage: primary[0] || backdrops[0] || posters[0], backdrops, posters, images: unique([...primary, ...fallback.backdrops, ...fallback.posters]).slice(0, 12) };
}

export async function getMovieGallery(movie: Movie): Promise<MovieGallery> {
  const fallback = fallbackGallery(movie);
  const mediaType = movie.tmdb?.type;
  const tmdbId = movie.tmdb?.id;
  const cacheKey = tmdbId && (mediaType === "movie" || mediaType === "tv") ? `${CACHE_PREFIX}${mediaType}_${tmdbId}` : "";
  if (cacheKey) {
    const cached = readRuntimeCache<MovieGallery>(cacheKey, 24 * 60 * 60 * 1000);
    if (cached) return cached;
  }

  let gallery: MovieGallery | undefined;
  if (tmdbId && (mediaType === "movie" || mediaType === "tv")) {
    try {
      const primary = tmdbImages(await tmdbRequest<TmdbImageResponse>(`/${mediaType}/${tmdbId}/images`));
      if (primary.length > 0) gallery = mergeGallery(primary, fallback);
    } catch { /* fallback provider below */ }
  }
  if (!gallery && movie.slug) {
    try {
      const primary = phimApiImages(await getMovieImages(movie.slug));
      if (primary.length > 0) gallery = mergeGallery(primary, fallback);
    } catch { /* poster/thumb fallback below */ }
  }
  const result = gallery || fallback;
  if (cacheKey) writeRuntimeCache(cacheKey, result);
  return result;
}
