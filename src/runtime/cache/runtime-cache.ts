import { safeLocalStorageGet, safeLocalStorageKeys, safeLocalStorageRemove, safeLocalStorageSet } from "../storage/local-store";

interface CacheEnvelope<T> {
  updatedAt: number;
  items: T;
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
}

export function clearRuntimeCacheByPrefixes(prefixes: string[]): void {
  const keys = safeLocalStorageKeys().filter((key) =>
    prefixes.some((prefix) => key.startsWith(prefix))
  );
  keys.forEach((key) => safeLocalStorageRemove(key));
}
