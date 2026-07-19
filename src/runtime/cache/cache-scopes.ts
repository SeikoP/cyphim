import { clearRuntimeCacheByPrefixes } from "./runtime-cache";

export type RuntimeCacheScope = "playback" | "tmdb" | "ophim" | "all";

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
  ophim: [
    "taxonomy_options_v2",
    "ophim_home_section_v1_",
    "ophim_browse_v1_",
    "translate_basic_v1_",
  ],
};

export function clearRuntimeCacheScope(scope: RuntimeCacheScope): void {
  if (scope === "all") {
    clearRuntimeCacheByPrefixes([
      ...CACHE_SCOPE_PREFIXES.playback,
      ...CACHE_SCOPE_PREFIXES.tmdb,
      ...CACHE_SCOPE_PREFIXES.ophim,
    ]);
    return;
  }

  clearRuntimeCacheByPrefixes(CACHE_SCOPE_PREFIXES[scope]);
}
