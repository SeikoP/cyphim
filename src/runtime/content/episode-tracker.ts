import { useSyncExternalStore } from "react";
import { safeLocalStorageGet, safeLocalStorageSet } from "../storage/local-store";
import { getRuntimeStatus } from "../status/runtime-status";
import { getActiveStorageUserId, getScopedStorageKey, subscribeToStorageScope } from "../storage/user-scope";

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
let currentStoreKey = "";
let maskedStoreSource: EpisodeTrackerStore | null = null;
let maskedStoreKey = "";
let maskedStoreCache: EpisodeTrackerStore | null = null;

function normalizeEpisodeName(value: string): string {
  return value.trim().toLocaleLowerCase("vi");
}

function getTrackerStorageKey(): string {
  return getScopedStorageKey(EPISODE_TRACKER_KEY);
}

function shouldHidePersonalEpisodeSignals(): boolean {
  const runtimeStatus = getRuntimeStatus();
  return runtimeStatus?.config.device === "android" && !getActiveStorageUserId();
}

function maskEntry(entry: EpisodeTrackerEntry): EpisodeTrackerEntry {
  if (!shouldHidePersonalEpisodeSignals() || !entry.hasNewEpisode) {
    return entry;
  }

  return {
    ...entry,
    hasNewEpisode: false,
  };
}

function readRawTrackerStore(): EpisodeTrackerStore {
  const storageKey = getTrackerStorageKey();
  if (currentStore && currentStoreKey === storageKey) {
    return currentStore;
  }
  currentStoreKey = storageKey;
  currentStore = safeLocalStorageGet<EpisodeTrackerStore>(storageKey, {});
  return currentStore;
}

function readTrackerStore(): EpisodeTrackerStore {
  const store = readRawTrackerStore();
  if (!shouldHidePersonalEpisodeSignals()) {
    return store;
  }

  const storageKey = getTrackerStorageKey();
  if (maskedStoreCache && maskedStoreSource === store && maskedStoreKey === storageKey) {
    return maskedStoreCache;
  }

  let changed = false;
  const maskedStore: EpisodeTrackerStore = {};
  Object.entries(store).forEach(([movieSlug, entry]) => {
    const maskedEntry = maskEntry(entry);
    maskedStore[movieSlug] = maskedEntry;
    if (maskedEntry !== entry) {
      changed = true;
    }
  });

  if (!changed) {
    maskedStoreSource = store;
    maskedStoreKey = storageKey;
    maskedStoreCache = store;
    return store;
  }

  maskedStoreSource = store;
  maskedStoreKey = storageKey;
  maskedStoreCache = maskedStore;
  return maskedStore;
}

function writeTrackerStore(store: EpisodeTrackerStore): void {
  currentStore = store;
  currentStoreKey = getTrackerStorageKey();
  maskedStoreSource = null;
  maskedStoreKey = "";
  maskedStoreCache = null;
  safeLocalStorageSet(currentStoreKey, store);
  window.dispatchEvent(new CustomEvent(EPISODE_TRACKER_EVENT));
  listeners.forEach((listener) => listener());
}

export function getEpisodeTrackerSnapshot(): EpisodeTrackerStore {
  return readTrackerStore();
}

export function getEpisodeTrackerEntry(movieSlug: string): EpisodeTrackerEntry | null {
  const slug = movieSlug.trim();
  if (!slug) return null;
  const entry = readRawTrackerStore()[slug] || null;
  return entry ? maskEntry(entry) : null;
}

export function syncLatestEpisode(movieSlug: string, latestEpisode: string): EpisodeTrackerEntry | null {
  const slug = movieSlug.trim();
  const latest = latestEpisode.trim();
  if (!slug || !latest) return null;

  const store = readRawTrackerStore();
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

  const store = readRawTrackerStore();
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
    const currentStorageKey = getTrackerStorageKey();
    if (!event.key || event.key === EPISODE_TRACKER_KEY || event.key === currentStorageKey) {
      currentStoreKey = currentStorageKey;
      currentStore = safeLocalStorageGet<EpisodeTrackerStore>(currentStorageKey, {});
      listener();
    }
  };

  const onCustomUpdate = () => {
    const storageKey = getTrackerStorageKey();
    currentStoreKey = storageKey;
    currentStore = safeLocalStorageGet<EpisodeTrackerStore>(storageKey, {});
    listener();
  };

  const unsubscribeScope = subscribeToStorageScope(() => {
    const storageKey = getTrackerStorageKey();
    currentStoreKey = storageKey;
    currentStore = safeLocalStorageGet<EpisodeTrackerStore>(storageKey, {});
    listener();
  });

  window.addEventListener("storage", onStorage);
  window.addEventListener(EPISODE_TRACKER_EVENT, onCustomUpdate);

  return () => {
    listeners.delete(listener);
    unsubscribeScope();
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EPISODE_TRACKER_EVENT, onCustomUpdate);
  };
}

export function useEpisodeTrackerSnapshot(): EpisodeTrackerStore {
  return useSyncExternalStore(subscribeEpisodeTracker, getEpisodeTrackerSnapshot, getEpisodeTrackerSnapshot);
}
