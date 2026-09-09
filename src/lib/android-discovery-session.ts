import { useCallback, useEffect, useState } from "react";
import { readNavigationEntryState, writeNavigationEntryState } from "../runtime/navigation/navigation-state";
import type { TmdbMediaType, TmdbRankingSort, TmdbRatingThreshold, TmdbTimeWindow, TmdbVoteCountThreshold } from "../services/tmdb-ranking";
import type { CatalogLanguage, CatalogListType, CatalogSortField, CatalogSortType } from "../types/phimapi";

export type AndroidDiscoverySourceKind =
  | "search"
  | "catalog"
  | "category"
  | "country"
  | "keyword"
  | "ranking";

export type AndroidDiscoverySearchType = "tat-ca" | "phim-le" | "phim-bo" | "hoat-hinh";

export interface AndroidDiscoverySessionState {
  keyword: string;
  listType: CatalogListType;
  sortField: CatalogSortField;
  sortType: CatalogSortType;
  year: string;
  category: string;
  country: string;
  language?: CatalogLanguage;
  searchType: AndroidDiscoverySearchType;
  sourceKind: AndroidDiscoverySourceKind;
  lockedCategory: string;
  lockedCountry: string;
  rankingMediaType: TmdbMediaType;
  rankingRegion: string;
  rankingYear: number;
  rankingTimeWindow: TmdbTimeWindow;
  rankingSortBy: TmdbRankingSort;
  rankingGenreId: string;
  rankingRating: TmdbRatingThreshold;
  rankingVoteCount: TmdbVoteCountThreshold;
}

export interface AndroidDiscoverySessionHydration {
  sourceKind: AndroidDiscoverySourceKind;
  keyword?: string;
  listType?: CatalogListType;
  sortField?: CatalogSortField;
  sortType?: CatalogSortType;
  year?: string;
  category?: string;
  country?: string;
  language?: CatalogLanguage;
  searchType?: AndroidDiscoverySearchType;
  lockedCategory?: string;
  lockedCountry?: string;
  rankingMediaType?: TmdbMediaType;
  rankingRegion?: string;
  rankingYear?: number;
  rankingTimeWindow?: TmdbTimeWindow;
  rankingSortBy?: TmdbRankingSort;
  rankingGenreId?: string;
  rankingRating?: TmdbRatingThreshold;
  rankingVoteCount?: TmdbVoteCountThreshold;
}

const STATE_NAMESPACE = "android-discovery";

export const DEFAULT_ANDROID_DISCOVERY_SESSION: AndroidDiscoverySessionState = {
  keyword: "",
  listType: "phim-moi-cap-nhat",
  sortField: "modified.time",
  sortType: "desc",
  year: "",
  category: "",
  country: "",
  language: undefined,
  searchType: "tat-ca",
  sourceKind: "catalog",
  lockedCategory: "",
  lockedCountry: "",
  rankingMediaType: "all",
  rankingRegion: "",
  rankingYear: 0,
  rankingTimeWindow: "week",
  rankingSortBy: "popularity.desc",
  rankingGenreId: "",
  rankingRating: 0,
  rankingVoteCount: 0,
};

function normalizeYear(value: string | number | undefined): string {
  return value ? String(value) : "";
}

function loadStoredSession(entryKey: string): AndroidDiscoverySessionState | null {
  const stored = readNavigationEntryState<Partial<AndroidDiscoverySessionState>>(entryKey, STATE_NAMESPACE);
  return stored ? { ...DEFAULT_ANDROID_DISCOVERY_SESSION, ...stored } : null;
}

function enforceLockedFilters(state: AndroidDiscoverySessionState): AndroidDiscoverySessionState {
  return {
    ...state,
    category: state.lockedCategory || state.category,
    country: state.lockedCountry || state.country,
  };
}

function cleanHydrationValue(value: string | number | undefined): string | number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string" && value.length === 0) return "";
  return value;
}

export function hydrateAndroidDiscoverySession(
  previous: AndroidDiscoverySessionState,
  hydration: AndroidDiscoverySessionHydration
): AndroidDiscoverySessionState {
  const next: AndroidDiscoverySessionState = {
    ...previous,
    sourceKind: hydration.sourceKind,
  };

  if (cleanHydrationValue(hydration.keyword) !== undefined) {
    next.keyword = hydration.keyword ?? "";
  }
  if (hydration.listType) {
    next.listType = hydration.listType;
  }
  if (hydration.sortField) {
    next.sortField = hydration.sortField;
  }
  if (hydration.sortType) {
    next.sortType = hydration.sortType;
  }
  if (cleanHydrationValue(hydration.year) !== undefined) {
    next.year = normalizeYear(hydration.year);
  }
  if (cleanHydrationValue(hydration.category) !== undefined) {
    next.category = hydration.category ?? "";
  }
  if (cleanHydrationValue(hydration.country) !== undefined) {
    next.country = hydration.country ?? "";
  }
  if (hydration.language !== undefined) {
    next.language = hydration.language;
  }
  if (hydration.searchType) {
    next.searchType = hydration.searchType;
  }
  if (cleanHydrationValue(hydration.lockedCategory) !== undefined) {
    next.lockedCategory = hydration.lockedCategory ?? "";
  }
  if (cleanHydrationValue(hydration.lockedCountry) !== undefined) {
    next.lockedCountry = hydration.lockedCountry ?? "";
  }
  if (hydration.rankingMediaType) {
    next.rankingMediaType = hydration.rankingMediaType;
  }
  if (cleanHydrationValue(hydration.rankingRegion) !== undefined) {
    next.rankingRegion = hydration.rankingRegion ?? "";
  }
  if (hydration.rankingYear !== undefined) {
    next.rankingYear = hydration.rankingYear;
  }
  if (hydration.rankingTimeWindow) {
    next.rankingTimeWindow = hydration.rankingTimeWindow;
  }
  if (hydration.rankingSortBy) {
    next.rankingSortBy = hydration.rankingSortBy;
  }
  if (cleanHydrationValue(hydration.rankingGenreId) !== undefined) {
    next.rankingGenreId = hydration.rankingGenreId ?? "";
  }
  if (hydration.rankingRating !== undefined) {
    next.rankingRating = hydration.rankingRating;
  }
  if (hydration.rankingVoteCount !== undefined) {
    next.rankingVoteCount = hydration.rankingVoteCount;
  }

  return enforceLockedFilters(next);
}

export function patchAndroidDiscoverySession(
  previous: AndroidDiscoverySessionState,
  patch: Partial<AndroidDiscoverySessionState>
): AndroidDiscoverySessionState {
  const next = enforceLockedFilters({
    ...previous,
    ...patch,
  });

  if (patch.lockedCategory !== undefined && !patch.lockedCategory && patch.category === undefined) {
    next.category = previous.category;
  }
  if (patch.lockedCountry !== undefined && !patch.lockedCountry && patch.country === undefined) {
    next.country = previous.country;
  }

  return next;
}

export function clearUnlockedAndroidDiscoverySession(
  previous: AndroidDiscoverySessionState
): AndroidDiscoverySessionState {
  return enforceLockedFilters({
    ...previous,
    keyword: "",
    year: "",
    category: previous.lockedCategory || "",
    country: previous.lockedCountry || "",
    language: undefined,
    searchType: "tat-ca",
    sortField: "modified.time",
    sortType: "desc",
  });
}

export function resetAndroidDiscoverySession(
  previous: AndroidDiscoverySessionState
): AndroidDiscoverySessionState {
  return enforceLockedFilters({
    ...DEFAULT_ANDROID_DISCOVERY_SESSION,
    lockedCategory: previous.lockedCategory,
    lockedCountry: previous.lockedCountry,
    category: previous.lockedCategory,
    country: previous.lockedCountry,
    language: undefined,
    sourceKind: previous.sourceKind,
    listType: previous.listType,
    rankingMediaType: previous.rankingMediaType,
    rankingRegion: previous.rankingRegion,
    rankingYear: previous.rankingYear,
    rankingTimeWindow: previous.rankingTimeWindow,
    rankingSortBy: previous.rankingSortBy,
    rankingGenreId: previous.rankingGenreId,
    rankingRating: previous.rankingRating,
    rankingVoteCount: previous.rankingVoteCount,
  });
}

export function useAndroidDiscoverySession(
  enabled: boolean,
  hydration: AndroidDiscoverySessionHydration,
  entryKey = "default"
) {
  const {
    category,
    country,
    language,
    keyword,
    listType,
    lockedCategory,
    lockedCountry,
    rankingMediaType,
    rankingGenreId,
    rankingRating,
    rankingRegion,
    rankingSortBy,
    rankingTimeWindow,
    rankingVoteCount,
    rankingYear,
    searchType,
    sortField,
    sortType,
    sourceKind,
    year,
  } = hydration;
  const [session, setSession] = useState<AndroidDiscoverySessionState>(() => {
    const base = loadStoredSession(entryKey);
    if (!enabled) return DEFAULT_ANDROID_DISCOVERY_SESSION;
    return base ?? hydrateAndroidDiscoverySession(DEFAULT_ANDROID_DISCOVERY_SESSION, hydration);
  });

  useEffect(() => {
    if (!enabled) return;
    setSession(() => loadStoredSession(entryKey) ?? hydrateAndroidDiscoverySession(DEFAULT_ANDROID_DISCOVERY_SESSION, {
      category,
      country,
      language,
      keyword,
      listType,
      lockedCategory,
      lockedCountry,
      rankingMediaType,
      rankingGenreId,
      rankingRating,
      rankingRegion,
      rankingSortBy,
      rankingTimeWindow,
      rankingVoteCount,
      rankingYear,
      searchType,
      sortField,
      sortType,
      sourceKind,
      year,
    }));
  }, [
    category,
    country,
    entryKey,
    language,
    enabled,
    keyword,
    listType,
    lockedCategory,
    lockedCountry,
    rankingMediaType,
    rankingGenreId,
    rankingRating,
    rankingRegion,
    rankingSortBy,
    rankingTimeWindow,
    rankingVoteCount,
    rankingYear,
    searchType,
    sortField,
    sortType,
    sourceKind,
    year,
  ]);

  useEffect(() => {
    if (!enabled) return;
    writeNavigationEntryState(entryKey, STATE_NAMESPACE, session);
  }, [enabled, entryKey, session]);

  const patchSession = useCallback((patch: Partial<AndroidDiscoverySessionState>) => {
    setSession((previous) => patchAndroidDiscoverySession(previous, patch));
  }, []);

  const clearUnlocked = useCallback(() => {
    setSession((previous) => clearUnlockedAndroidDiscoverySession(previous));
  }, []);

  const clearAll = useCallback(() => {
    setSession((previous) => resetAndroidDiscoverySession(previous));
  }, []);

  return {
    session,
    setSession,
    patchSession,
    clearUnlocked,
    clearAll,
  };
}
