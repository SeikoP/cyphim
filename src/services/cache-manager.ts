import { clearContinueWatchingSourceCache } from "./library";
import { clearRuntimeCacheScope } from "../runtime/cache/cache-scopes";

export function clearPlaybackCaches(): void {
  clearContinueWatchingSourceCache();

  try {
    clearRuntimeCacheScope("playback");
  } catch {
    // Ignore localStorage failures so settings UI does not break.
  }
}
