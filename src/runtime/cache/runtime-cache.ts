import { safeLocalStorageGet, safeLocalStorageKeys, safeLocalStorageRemove, safeLocalStorageSet } from "../storage/local-store";

interface CacheEnvelope<T> {
  updatedAt: number;
  items: T;
}

const RUNTIME_CACHE_LIMITS = [
  { prefix: "phimapi_catalog_v1_", maxEntries: 40 },
  { prefix: "phimapi_actor_search_v1_", maxEntries: 24 },
  { prefix: "series_seasons_v1_", maxEntries: 24 },
  { prefix: "translate_basic_v1_", maxEntries: 80 },
  { prefix: "tmdb_image_gallery_v1_", maxEntries: 40 },
  { prefix: "tmdb_personal_schedule_v1_", maxEntries: 12 },
  { prefix: "home_trending_v2_", maxEntries: 16 },
] as const;

function trimRuntimeCache(key: string): void {
  const limit = RUNTIME_CACHE_LIMITS.find((entry) => key.startsWith(entry.prefix));
  if (!limit) return;

  const entries = safeLocalStorageKeys()
    .filter((candidate) => candidate.startsWith(limit.prefix))
    .map((candidate) => ({
      key: candidate,
      updatedAt: safeLocalStorageGet<CacheEnvelope<unknown> | null>(candidate, null)?.updatedAt ?? 0,
    }))
    .sort((left, right) => right.updatedAt - left.updatedAt);

  entries.slice(limit.maxEntries).forEach((entry) => safeLocalStorageRemove(entry.key));
}

export function readRuntimeCache<T>(key: string, ttlMs: number): T | null {
  const payload = safeLocalStorageGet<CacheEnvelope<T> | null>(key, null);
  if (!payload) return null;
  if (Date.now() - payload.updatedAt > ttlMs) {
    safeLocalStorageRemove(key);
    return null;
  }
  return payload.items;
}

export function writeRuntimeCache<T>(key: string, items: T): void {
  safeLocalStorageSet(key, {
    updatedAt: Date.now(),
    items,
  } satisfies CacheEnvelope<T>);
  trimRuntimeCache(key);
}

export function clearRuntimeCacheByPrefixes(prefixes: string[]): void {
  const keys = safeLocalStorageKeys().filter((key) =>
    prefixes.some((prefix) => key.startsWith(prefix))
  );
  keys.forEach((key) => safeLocalStorageRemove(key));
}
