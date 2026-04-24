import { useSyncExternalStore } from "react";
import { safeLocalStorageGet, safeLocalStorageSet } from "../storage/local-store";

const EPISODE_TRACKER_KEY = "cyphim_episode_tracker_v1";
const EPISODE_TRACKER_EVENT = "cyphim:episode-tracker-updated";

export interface EpisodeTrackerEntry {
  movieSlug: string;
  lastKnownEpisode: string;
  lastSeenEpisode: string;
  updatedAt: number;
  hasNewEpisode: boolean;
}

type EpisodeTrackerStore = Record<string, EpisodeTrackerEntry>;

const listeners = new Set<() => void>();
let currentStore: EpisodeTrackerStore | null = null;

function normalizeEpisodeName(value: string): string {
  return value.trim().toLocaleLowerCase("vi");
}

function readTrackerStore(): EpisodeTrackerStore {
  if (currentStore) {
    return currentStore;
  }
  currentStore = safeLocalStorageGet<EpisodeTrackerStore>(EPISODE_TRACKER_KEY, {});
  return currentStore;
}

function writeTrackerStore(store: EpisodeTrackerStore): void {
  currentStore = store;
  safeLocalStorageSet(EPISODE_TRACKER_KEY, store);
  window.dispatchEvent(new CustomEvent(EPISODE_TRACKER_EVENT));
  listeners.forEach((listener) => listener());
}

export function getEpisodeTrackerSnapshot(): EpisodeTrackerStore {
  return readTrackerStore();
}

export function getEpisodeTrackerEntry(movieSlug: string): EpisodeTrackerEntry | null {
  const slug = movieSlug.trim();
  if (!slug) return null;
  return readTrackerStore()[slug] || null;
}

export function syncLatestEpisode(movieSlug: string, latestEpisode: string): EpisodeTrackerEntry | null {
  const slug = movieSlug.trim();
  const latest = latestEpisode.trim();
  if (!slug || !latest) return null;

  const store = readTrackerStore();
  const existing = store[slug];

  if (!existing) {
    const created: EpisodeTrackerEntry = {
      movieSlug: slug,
      lastKnownEpisode: latest,
      lastSeenEpisode: latest,
      updatedAt: Date.now(),
      hasNewEpisode: false,
    };
    writeTrackerStore({
      ...store,
      [slug]: created,
    });
    return created;
  }

  const unchanged = normalizeEpisodeName(existing.lastKnownEpisode) === normalizeEpisodeName(latest);
  if (unchanged) {
    return existing;
  }

  const next: EpisodeTrackerEntry = {
    ...existing,
    lastKnownEpisode: latest,
    updatedAt: Date.now(),
    hasNewEpisode: normalizeEpisodeName(existing.lastSeenEpisode) !== normalizeEpisodeName(latest),
  };

  writeTrackerStore({
    ...store,
    [slug]: next,
  });
  return next;
}

export function markEpisodeAsSeen(movieSlug: string, episodeName: string): EpisodeTrackerEntry | null {
  const slug = movieSlug.trim();
  const seen = episodeName.trim();
  if (!slug || !seen) return null;

  const store = readTrackerStore();
  const existing = store[slug];
  const lastKnownEpisode = existing?.lastKnownEpisode || seen;
  const hasNewEpisode = normalizeEpisodeName(lastKnownEpisode) !== normalizeEpisodeName(seen);

  const next: EpisodeTrackerEntry = {
    movieSlug: slug,
    lastKnownEpisode,
    lastSeenEpisode: seen,
    updatedAt: Date.now(),
    hasNewEpisode,
  };

  writeTrackerStore({
    ...store,
    [slug]: next,
  });
  return next;
}

export function hasTrackedNewEpisode(movieSlug: string, fallbackCurrentEpisode = ""): boolean {
  const entry = getEpisodeTrackerEntry(movieSlug);
  if (entry) {
    return entry.hasNewEpisode;
  }
  const current = fallbackCurrentEpisode.trim();
  return Boolean(current);
}

export function getTrackedNewEpisodeEntries(): EpisodeTrackerEntry[] {
  return Object.values(readTrackerStore())
    .filter((entry) => entry.hasNewEpisode)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getTrackedNewEpisodeCount(): number {
  return getTrackedNewEpisodeEntries().length;
}

export function subscribeEpisodeTracker(listener: () => void): () => void {
  listeners.add(listener);

  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === EPISODE_TRACKER_KEY) {
      currentStore = safeLocalStorageGet<EpisodeTrackerStore>(EPISODE_TRACKER_KEY, {});
      listener();
    }
  };

  const onCustomUpdate = () => {
    currentStore = safeLocalStorageGet<EpisodeTrackerStore>(EPISODE_TRACKER_KEY, {});
    listener();
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener(EPISODE_TRACKER_EVENT, onCustomUpdate);

  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EPISODE_TRACKER_EVENT, onCustomUpdate);
  };
}

export function useEpisodeTrackerSnapshot(): EpisodeTrackerStore {
  return useSyncExternalStore(subscribeEpisodeTracker, getEpisodeTrackerSnapshot, getEpisodeTrackerSnapshot);
}
