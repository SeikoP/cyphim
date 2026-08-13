import { clearRuntimeCacheByPrefixes } from "./runtime-cache";

export type RuntimeCacheScope = "playback" | "tmdb" | "all";

const CACHE_SCOPE_PREFIXES: Record<Exclude<RuntimeCacheScope, "all">, string[]> = {
  playback: [],
  tmdb: [
    "home_trending_v1_",
    "tmdb_trending_section_v3_",
    "tmdb_trending_section_v2_",
    "tmdb_trending_v1",
    "tmdb_ranking_v1_",
    "tmdb_ranking_v2_",
    "tmdb_image_gallery_v1_",
    "tmdb_personal_schedule_v1_",
  ],
};

export function clearRuntimeCacheScope(scope: RuntimeCacheScope): void {
  if (scope === "all") {
    clearRuntimeCacheByPrefixes([
      ...CACHE_SCOPE_PREFIXES.playback,
      ...CACHE_SCOPE_PREFIXES.tmdb,
      "translate_basic_v1_",
    ]);
    return;
  }

  clearRuntimeCacheByPrefixes(CACHE_SCOPE_PREFIXES[scope]);
}
