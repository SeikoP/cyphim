/**
 * Compatibility barrel for tests and integrations that still import the old service name.
 * Application source should import the focused service that owns each capability.
 */
export { decodeUnicode } from "./text";
export { getPosterUrl } from "./poster";
export { getMovieGallery } from "./movie-gallery";
export type { MovieGallery, MovieGalleryImage } from "./movie-gallery";
export * from "./tmdb-ranking";
