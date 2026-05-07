import type { ContinueWatchingItem } from "./library";

function normalizeComparableText(value: string | null | undefined): string {
  return (value || "")
    .trim()
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ");
}

export function pickPreferredWatchText(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return "";
}

export function pickPreferredWatchNumber(...values: Array<number | null | undefined>): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

export function isFallbackWatchMovieName(movieName: string | null | undefined, movieSlug: string): boolean {
  const normalizedName = normalizeComparableText(movieName);
  if (!normalizedName) return true;

  const normalizedSlug = normalizeComparableText(movieSlug);
  return Boolean(normalizedSlug) && normalizedName === normalizedSlug;
}

export function pickPreferredWatchMovieName(
  movieSlug: string,
  ...values: Array<string | null | undefined>
): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim() && !isFallbackWatchMovieName(value, movieSlug)) {
      return value;
    }
  }

  return pickPreferredWatchText(...values, movieSlug);
}

export function hasWatchHistoryMetadataGaps(item: Pick<
  ContinueWatchingItem,
  | "movieSlug"
  | "movieName"
  | "posterUrl"
  | "thumbUrl"
  | "originName"
  | "year"
  | "currentEpisode"
  | "episodeCurrent"
  | "episodeSlug"
  | "embedUrl"
  | "m3u8Url"
  | "mediaUrl"
  | "mpegtsUrl"
>): boolean {
  return isFallbackWatchMovieName(item.movieName, item.movieSlug) ||
    !item.posterUrl ||
    !item.thumbUrl ||
    !item.originName ||
    !pickPreferredWatchNumber(item.year) ||
    !item.currentEpisode ||
    !item.episodeCurrent ||
    !item.episodeSlug ||
    !(item.embedUrl || item.m3u8Url || item.mediaUrl || item.mpegtsUrl);
}
