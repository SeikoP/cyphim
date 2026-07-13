function normalizeMovieIdentityText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function resolveCanonicalMovieKey(input: {
  tmdbId?: string | number;
  imdbId?: string | number;
  originName?: string;
  name?: string;
  year?: number;
  slug?: string;
}): string {
  if (input.tmdbId) return `tmdb:${input.tmdbId}`;
  if (input.imdbId) return `imdb:${input.imdbId}`;

  const title = normalizeMovieIdentityText(input.originName || input.name || input.slug || "");
  if (!title) return "";
  return input.year ? `title:${title}:${input.year}` : `title:${title}`;
}
