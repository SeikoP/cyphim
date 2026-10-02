import { resolveSeasonEpisodeKey } from "../lib/episode-identity";
import { supabase } from "../lib/supabase";
import { registerOperationFailure, registerOperationRecovery } from "../runtime/recovery/operation-recovery";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getRuntimeStatus } from "../runtime/status/runtime-status";
import type { Movie } from "../types/movie";
import { getMovieDetail } from "./phimapi/detail";
import { getCachedCloudUserId, resolveCloudUserId } from "./cloud-session";
import {
  CONTINUE_STORAGE_KEY,
  FAVORITES_STORAGE_KEY,
  findContinueWatchingItem,
  getContinueWatching,
  getFavorites,
  mergeContinueWatching,
  mergeFavorites,
  resolveContinueEpisodeKey,
  setContinueWatching,
  setFavorites,
  upsertContinueWatching,
  type ContinueWatchingItem,
} from "./library";
import {
  hasCompletedGuestImport,
  markGuestImportCompleted,
  readScopedStorageValueForUser,
} from "./account-sync";
import { syncNotificationPrefsWithCloud } from "./notification-prefs";
import { syncUserSettings } from "./user-settings";
import {
  beginWatchHistorySync,
  clearWatchHistoryEnrichment,
  completeWatchHistorySync,
  failWatchHistorySync,
  markWatchHistorySyncPending,
} from "./watch-history-sync-status";
import {
  beginCloudSyncDomain,
  completeCloudSyncDomain,
  failCloudSyncDomain,
  getCloudSyncStatus,
  markCloudSyncDomainPending,
  type CloudSyncDomain,
  type CloudSyncDomainStatus,
} from "./cloud-sync-status";
import { syncWatchlistsWithCloud } from "./watchlists";

// TODO(architecture): Split watch history, favorites, settings, and watchlist sync into separate service modules.
let watchHistoryRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let watchHistoryRealtimeUserId = "";
let watchHistoryRealtimeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const WATCH_HISTORY_PENDING_OPS_KEY = "cyphim_watch_history_pending_ops_v1";
const WATCH_HISTORY_OUTBOX_KEY = "cyphim_watch_history_outbox_v2";
const WATCH_HISTORY_LEGACY_PENDING_OPS_KEY = WATCH_HISTORY_PENDING_OPS_KEY;
const DEVICE_ID_STORAGE_KEY = "cyphim_device_id_v1";
const FAVORITES_PENDING_OPS_KEY = "cyphim_favorites_pending_ops_v1";
const WATCH_HISTORY_GUEST_IMPORT_DOMAIN = "watch-history";
const FAVORITES_GUEST_IMPORT_DOMAIN = "favorites";
const WATCH_HISTORY_CLOUD_PAGE_SIZE = 1000;

export type LibrarySyncMode = "local-first" | "cloud-authoritative";
export type CloudLibrarySyncStatus = "synced" | "failed";

export interface CloudLibrarySyncDomainResult {
  domain: CloudSyncDomain;
  status: CloudLibrarySyncStatus;
  pendingCount: number;
  lastSuccessfulSyncAt: number | null;
  error?: string;
}

export interface CloudLibrarySyncResult {
  ok: boolean;
  startedAt: number;
  finishedAt: number;
  domains: Record<CloudSyncDomain, CloudLibrarySyncDomainResult>;
  lastSuccessfulSyncAt: number | null;
}

interface DomainSyncOptions {
  mode?: LibrarySyncMode;
  userId?: string;
}

function resolveLibrarySyncMode(mode?: LibrarySyncMode): LibrarySyncMode {
  if (mode) return mode;
  return getRuntimeStatus()?.config.device === "android" ? "cloud-authoritative" : "local-first";
}

function resolveWatchHistorySyncMode(mode?: LibrarySyncMode): LibrarySyncMode {
  return mode ?? "cloud-authoritative";
}

type WatchHistoryPendingOp =
  | {
      type: "upsert-entry";
      key: string;
      item: ContinueWatchingItem;
    }
  | {
      type: "delete-entry";
      key: string;
      movieSlug: string;
      episodeName: string;
      episodeSlug?: string;
      episodeKey?: string;
      deletedAt?: string;
    };

type FavoritePendingOp =
  | {
      type: "add-favorite";
      movie: Movie;
      updatedAt?: string;
    }
  | {
      type: "remove-favorite";
      movieSlug: string;
      removedAt?: string;
    };

interface ActiveWatchProgressSession {
  movieSlug: string;
  canonicalMovieKey?: string;
  episodeKey: string;
  sessionId: string;
  updatedAt: number;
}

let activeWatchProgressSession: ActiveWatchProgressSession | null = null;
let watchHistoryOutboxFlushTimer: ReturnType<typeof setTimeout> | null = null;
const progressVersionsBySession = new Map<string, number>();

interface WatchCheckpointCompareOptions {
  allowProgressReset?: boolean;
}

function readWatchHistoryPendingOps(): WatchHistoryPendingOp[] {
  const pending = safeLocalStorageGet<WatchHistoryPendingOp[]>(WATCH_HISTORY_OUTBOX_KEY, []);
  if (Array.isArray(pending) && pending.length > 0) return pending;

  const legacyPending = safeLocalStorageGet<WatchHistoryPendingOp[]>(WATCH_HISTORY_LEGACY_PENDING_OPS_KEY, []);
  return Array.isArray(legacyPending) ? legacyPending : [];
}

function writeWatchHistoryPendingOps(ops: WatchHistoryPendingOp[]): void {
  safeLocalStorageSet(WATCH_HISTORY_OUTBOX_KEY, ops);
  safeLocalStorageSet(WATCH_HISTORY_LEGACY_PENDING_OPS_KEY, ops);
}

export function getPendingWatchHistorySyncCount(): number {
  return readWatchHistoryPendingOps().length;
}

function getWatchHistorySyncCloudEnabled(): boolean {
  return getRuntimeStatus()?.config.cloudEnabled ?? true;
}

function formatCloudSyncError(error: unknown, fallback: string): Error {
  if (error instanceof Error) return error;
  const message = String((error as { message?: unknown } | null)?.message || error || fallback);
  return new Error(message);
}

function sanitizeNonNegativeNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  return fallback;
}

function sanitizeOptionalTimestamp(value: unknown): number | undefined {
  const sanitized = sanitizeNonNegativeNumber(value, -1);
  return sanitized >= 0 ? sanitized : undefined;
}

function sanitizeWatchHistoryProgressFields(
  item: Pick<
    ContinueWatchingItem,
    "currentTime" | "resumeTime" | "duration" | "updatedAt" | "lastCheckpointAt" | "completedAt" | "progressVersion"
  >
): Pick<
  ContinueWatchingItem,
  "currentTime" | "resumeTime" | "duration" | "updatedAt" | "lastCheckpointAt" | "completedAt" | "progressVersion"
> {
  const currentTime = sanitizeNonNegativeNumber(item.currentTime);
  const resumeTime = Math.max(currentTime, sanitizeNonNegativeNumber(item.resumeTime, currentTime));
  const updatedAt = sanitizeNonNegativeNumber(item.updatedAt, Date.now());

  return {
    currentTime: resumeTime,
    resumeTime,
    duration: sanitizeNonNegativeNumber(item.duration),
    updatedAt,
    lastCheckpointAt: sanitizeOptionalTimestamp(item.lastCheckpointAt),
    completedAt: sanitizeOptionalTimestamp(item.completedAt),
    progressVersion: sanitizeNonNegativeNumber(item.progressVersion),
  };
}

function createStableId(prefix: string): string {
  const cryptoApi = typeof crypto !== "undefined" ? crypto : null;
  if (cryptoApi?.randomUUID) return `${prefix}_${cryptoApi.randomUUID()}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getWatchHistoryDeviceId(): string {
  const existing = safeLocalStorageGet<string>(DEVICE_ID_STORAGE_KEY, "");
  if (existing && existing.trim()) return existing;
  const nextId = createStableId("device");
  safeLocalStorageSet(DEVICE_ID_STORAGE_KEY, nextId);
  return nextId;
}

export function createWatchProgressSessionId(): string {
  return createStableId("session");
}

function getWatchHistoryOpKey(item: Pick<ContinueWatchingItem, "movieSlug" | "canonicalMovieKey" | "episodeName" | "episodeSlug" | "episodeKey">): string {
  return `${item.canonicalMovieKey || item.movieSlug}__${item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)}`;
}

function getNextProgressVersion(sessionId: string): number {
  const next = (progressVersionsBySession.get(sessionId) ?? 0) + 1;
  progressVersionsBySession.set(sessionId, next);
  return next;
}

function isCompletedProgress(item: Pick<ContinueWatchingItem, "currentTime" | "duration">): boolean {
  return item.duration > 0 && item.duration - item.currentTime <= 15;
}

function normalizeWatchHistoryItem(item: ContinueWatchingItem, options: { sessionId?: string } = {}): ContinueWatchingItem {
  const sessionId = item.sessionId || options.sessionId || createWatchProgressSessionId();
  const now = Date.now();
  const episodeKey = item.episodeKey || resolveSeasonEpisodeKey(item.episodeName, item.episodeSlug, item.seasonNumber);
  const sanitizedProgress = sanitizeWatchHistoryProgressFields(item);
  const completedAt = sanitizedProgress.completedAt || (isCompletedProgress(sanitizedProgress) ? now : undefined);

  return {
    ...item,
    ...sanitizedProgress,
    episodeKey,
    deviceId: item.deviceId || getWatchHistoryDeviceId(),
    sessionId,
    progressVersion: sanitizedProgress.progressVersion || getNextProgressVersion(sessionId),
    lastCheckpointAt: sanitizedProgress.lastCheckpointAt || sanitizedProgress.updatedAt || now,
    completedAt,
    updatedAt: sanitizedProgress.updatedAt || now,
  };
}

function markActiveWatchProgressSession(item: ContinueWatchingItem): void {
  if (!item.sessionId) return;
  activeWatchProgressSession = {
    movieSlug: item.movieSlug,
    canonicalMovieKey: item.canonicalMovieKey,
    episodeKey: item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug),
    sessionId: item.sessionId,
    updatedAt: Date.now(),
  };
}

export function clearActiveWatchProgressSession(sessionId?: string): void {
  if (!activeWatchProgressSession) return;
  if (sessionId && activeWatchProgressSession.sessionId !== sessionId) return;
  activeWatchProgressSession = null;
}

function protectActiveWatchProgress(cloudItems: ContinueWatchingItem[]): ContinueWatchingItem[] {
  if (!activeWatchProgressSession) return cloudItems;
  if (Date.now() - activeWatchProgressSession.updatedAt > 2 * 60 * 60 * 1000) {
    activeWatchProgressSession = null;
    return cloudItems;
  }

  const activeLocalItem = getContinueWatching().find((item) => (
    (item.canonicalMovieKey || item.movieSlug) === (activeWatchProgressSession?.canonicalMovieKey || activeWatchProgressSession?.movieSlug) &&
    (item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)) === activeWatchProgressSession?.episodeKey
  ));
  if (!activeLocalItem) return cloudItems;

  const activeCloudItems = cloudItems.filter((item) => (
    (item.canonicalMovieKey || item.movieSlug) === (activeWatchProgressSession?.canonicalMovieKey || activeWatchProgressSession?.movieSlug) &&
    (item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)) === activeWatchProgressSession?.episodeKey
  ));
  const betterCloudItem = activeCloudItems.find((item) => (
    item.sessionId !== activeWatchProgressSession?.sessionId &&
    shouldPreferWatchCheckpoint(item, activeLocalItem)
  ));
  if (betterCloudItem) {
    activeWatchProgressSession = null;
    return cloudItems;
  }

  const filteredCloudItems = cloudItems.filter((item) => !(
    (item.canonicalMovieKey || item.movieSlug) === (activeWatchProgressSession?.canonicalMovieKey || activeWatchProgressSession?.movieSlug) &&
    (item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)) === activeWatchProgressSession?.episodeKey &&
    item.sessionId !== activeWatchProgressSession?.sessionId
  ));

  return mergeContinueWatching([activeLocalItem], filteredCloudItems);
}

function enqueueWatchHistoryUpsert(item: ContinueWatchingItem, options: WatchCheckpointCompareOptions = {}): void {
  const key = getWatchHistoryOpKey(item);
  let authoritativeItem = item;
  const filtered = readWatchHistoryPendingOps().filter((op) => {
    if (op.key !== key) return true;
    if (op.type === "upsert-entry" && shouldPreferWatchCheckpoint(op.item, authoritativeItem, options)) {
      authoritativeItem = op.item;
    }
    return false;
  });
  filtered.push({ type: "upsert-entry", key, item: authoritativeItem });
  writeWatchHistoryPendingOps(filtered);
}

function enqueueWatchHistoryDelete(movieSlug: string, episodeName: string, episodeSlug?: string): void {
  const episodeKey = resolveContinueEpisodeKey(episodeName, episodeSlug);
  const key = `${movieSlug}__${episodeKey}`;
  const filtered = readWatchHistoryPendingOps().filter((op) => op.key !== key);
  filtered.push({ type: "delete-entry", key, movieSlug, episodeName, episodeSlug, episodeKey, deletedAt: nowIso() });
  writeWatchHistoryPendingOps(filtered);
}

function scheduleWatchHistoryOutboxFlush(delayMs = 800): void {
  if (watchHistoryOutboxFlushTimer) {
    clearTimeout(watchHistoryOutboxFlushTimer);
  }

  watchHistoryOutboxFlushTimer = setTimeout(() => {
    watchHistoryOutboxFlushTimer = null;
    syncWatchHistoryWithCloud().catch((error) => {
      registerOperationFailure("cloud-sync", error);
    });
  }, delayMs);
}

function readFavoritePendingOps(): FavoritePendingOp[] {
  const pending = safeLocalStorageGet<FavoritePendingOp[]>(FAVORITES_PENDING_OPS_KEY, []);
  return Array.isArray(pending) ? pending : [];
}

function writeFavoritePendingOps(ops: FavoritePendingOp[]): void {
  safeLocalStorageSet(FAVORITES_PENDING_OPS_KEY, ops);
}

export function getPendingFavoriteSyncCount(): number {
  return readFavoritePendingOps().length;
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseIsoTimestamp(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function isCloudFavoriteDeleted(record: CloudFavoriteRecord): boolean {
  return parseIsoTimestamp(record.deleted_at) > 0;
}

function getCloudFavoriteMutationTime(record: CloudFavoriteRecord): number {
  return Math.max(parseIsoTimestamp(record.deleted_at), parseIsoTimestamp(record.updated_at));
}

function enqueueFavoriteAdd(movie: Movie): void {
  const snapshot = buildFavoriteSnapshot(movie);
  const filtered = readFavoritePendingOps().filter((op) => {
    if (op.type === "remove-favorite") return op.movieSlug !== snapshot.slug;
    return op.movie.slug !== snapshot.slug;
  });
  filtered.push({ type: "add-favorite", movie: snapshot, updatedAt: nowIso() });
  writeFavoritePendingOps(filtered);
  markCloudSyncDomainPending("favorites", {
    pendingCount: filtered.length,
    cloudEnabled: getRuntimeStatus()?.config.cloudEnabled ?? true,
    retryable: true,
  });
}

function enqueueFavoriteRemove(movieSlug: string): void {
  const filtered = readFavoritePendingOps().filter((op) => {
    if (op.type === "remove-favorite") return op.movieSlug !== movieSlug;
    return op.movie.slug !== movieSlug;
  });
  filtered.push({ type: "remove-favorite", movieSlug, removedAt: nowIso() });
  writeFavoritePendingOps(filtered);
  markCloudSyncDomainPending("favorites", {
    pendingCount: filtered.length,
    cloudEnabled: getRuntimeStatus()?.config.cloudEnabled ?? true,
    retryable: true,
  });
}

function scheduleRealtimeWatchHistoryPull(delayMs = 60) {
  if (watchHistoryRealtimeDebounceTimer) {
    clearTimeout(watchHistoryRealtimeDebounceTimer);
  }

  watchHistoryRealtimeDebounceTimer = setTimeout(() => {
    syncWatchHistoryWithCloud().catch(() => {
      // Không chặn UX nếu pull realtime lỗi tạm thời.
    });
  }, delayMs);
}

export interface CloudWatchRecord {
  id?: string;
  user_id?: string;
  movie_slug: string;
  canonical_movie_key?: string;
  season_number?: number;
  movie_name: string;
  poster_url: string;
  thumb_url?: string;
  origin_name?: string;
  year?: number;
  current_episode?: string;
  episode_current?: string;
  episode_name: string;
  episode_slug?: string;
  episode_key?: string;
  embed_url?: string;
  m3u8_url?: string;
  media_url?: string;
  mpegts_url?: string;
  current_time_seconds?: number | string | null;
  resume_time_seconds?: number | string | null;
  duration_seconds?: number | string | null;
  // Backward compatibility
  current_time?: number | string | null;
  duration?: number | string | null;
  progress_source?: ContinueWatchingItem["progressSource"];
  subtitle_lang_used?: string;
  quality_watched?: string;
  device_name?: string;
  device_id?: string;
  session_id?: string;
  progress_version?: number | string | null;
  last_checkpoint_at?: string;
  completed_at?: string | null;
  deleted_at?: string | null;
  updated_at?: string;
}

export interface CloudFavoriteRecord {
  id?: string;
  user_id?: string;
  movie_slug: string;
  movie_name: string;
  origin_name?: string;
  poster_url?: string;
  thumb_url?: string;
  year?: number;
  quality?: string;
  lang?: string;
  time?: string;
  total_episodes?: number;
  current_episode?: string;
  episode_current?: string;
  updated_at?: string;
  deleted_at?: string | null;
}

function pickPreferredText(...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return "";
}

function pickPreferredNumber(...values: Array<number | null | undefined>): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }
  return undefined;
}

function coerceWatchNumber(value: number | string | null | undefined): number {
  if (typeof value === "number") return Number.isFinite(value) ? Math.max(0, value) : 0;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  return 0;
}

function coerceWatchTimestamp(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function hasWatchHistorySnapshotGaps(item: ContinueWatchingItem): boolean {
  return !item.posterUrl ||
    !item.thumbUrl ||
    !item.originName ||
    !(item.embedUrl || item.m3u8Url || item.mediaUrl || item.mpegtsUrl);
}

async function enrichWatchHistorySnapshot(item: ContinueWatchingItem): Promise<ContinueWatchingItem> {
  if (!item.movieSlug || !hasWatchHistorySnapshotGaps(item)) return item;

  try {
    const detail = await getMovieDetail(item.movieSlug);
    const preferredExistingMovieName = item.movieName && item.movieName !== item.movieSlug ? item.movieName : "";
    const matchedEpisode = detail.episodes
      .flatMap((server) => Array.isArray(server.items) ? server.items : Array.isArray(server.server_data) ? server.server_data : [])
      .find((episode) => (
        (item.episodeSlug && episode.slug === item.episodeSlug) ||
        episode.name === item.episodeName
      ));

    return {
      ...item,
      canonicalMovieKey: item.canonicalMovieKey || detail.movie?.canonicalMovieKey,
      seasonNumber: item.seasonNumber ?? detail.movie?.tmdb?.season,
      episodeKey: item.episodeKey || resolveSeasonEpisodeKey(
        item.episodeName,
        item.episodeSlug || matchedEpisode?.slug,
        item.seasonNumber ?? detail.movie?.tmdb?.season,
      ),
      movieName: pickPreferredText(preferredExistingMovieName, detail.movie?.name, detail.movie?.origin_name, item.movieSlug),
      posterUrl: pickPreferredText(item.posterUrl, detail.movie?.poster_url, detail.movie?.thumb_url),
      thumbUrl: pickPreferredText(item.thumbUrl, detail.movie?.thumb_url, detail.movie?.poster_url),
      originName: pickPreferredText(item.originName, detail.movie?.origin_name, detail.movie?.original_name),
      year: pickPreferredNumber(item.year, detail.movie?.year),
      currentEpisode: pickPreferredText(item.currentEpisode, detail.movie?.current_episode),
      episodeCurrent: pickPreferredText(item.episodeCurrent, detail.movie?.episode_current),
      episodeSlug: pickPreferredText(item.episodeSlug, matchedEpisode?.slug),
      embedUrl: pickPreferredText(item.embedUrl, matchedEpisode?.link_embed, matchedEpisode?.embed),
      m3u8Url: pickPreferredText(item.m3u8Url, matchedEpisode?.link_m3u8, matchedEpisode?.m3u8),
    };
  } catch {
    return item;
  }
}

async function buildWatchHistorySnapshot(item: ContinueWatchingItem): Promise<ContinueWatchingItem> {
  const existing = findContinueWatchingItem(
    item.movieSlug,
    item.episodeName,
    item.episodeSlug,
    item.canonicalMovieKey,
    item.episodeKey,
  );
  const sanitizedItem = { ...item, ...sanitizeWatchHistoryProgressFields(item) };
  const sanitizedExisting = existing ? { ...existing, ...sanitizeWatchHistoryProgressFields(existing) } : undefined;
  const treatAsReplayReset = shouldTreatWatchCheckpointAsReplayReset(sanitizedItem, sanitizedExisting);
  const episodeKey = sanitizedItem.episodeKey ||
    sanitizedExisting?.episodeKey ||
    resolveSeasonEpisodeKey(sanitizedItem.episodeName, sanitizedItem.episodeSlug, sanitizedItem.seasonNumber);
  const snapshot = {
    ...sanitizedExisting,
    ...sanitizedItem,
    movieName: pickPreferredText(sanitizedItem.movieName, sanitizedExisting?.movieName, sanitizedItem.movieSlug),
    posterUrl: pickPreferredText(sanitizedItem.posterUrl, sanitizedExisting?.posterUrl),
    thumbUrl: pickPreferredText(sanitizedItem.thumbUrl, sanitizedExisting?.thumbUrl),
    originName: pickPreferredText(sanitizedItem.originName, sanitizedExisting?.originName),
    year: pickPreferredNumber(sanitizedItem.year, sanitizedExisting?.year),
    currentEpisode: pickPreferredText(sanitizedItem.currentEpisode, sanitizedExisting?.currentEpisode),
    episodeCurrent: pickPreferredText(sanitizedItem.episodeCurrent, sanitizedExisting?.episodeCurrent),
    episodeKey,
    episodeSlug: pickPreferredText(sanitizedItem.episodeSlug, sanitizedExisting?.episodeSlug),
    embedUrl: pickPreferredText(sanitizedItem.embedUrl, sanitizedExisting?.embedUrl),
    m3u8Url: pickPreferredText(sanitizedItem.m3u8Url, sanitizedExisting?.m3u8Url),
    mediaUrl: pickPreferredText(sanitizedItem.mediaUrl, sanitizedExisting?.mediaUrl),
    mpegtsUrl: pickPreferredText(sanitizedItem.mpegtsUrl, sanitizedExisting?.mpegtsUrl),
    subtitleLangUsed: pickPreferredText(sanitizedItem.subtitleLangUsed, sanitizedExisting?.subtitleLangUsed),
    qualityWatched: pickPreferredText(sanitizedItem.qualityWatched, sanitizedExisting?.qualityWatched),
    deviceName: pickPreferredText(sanitizedItem.deviceName, sanitizedExisting?.deviceName, getRuntimeDeviceName()),
    deviceId: pickPreferredText(sanitizedItem.deviceId, sanitizedExisting?.deviceId, getWatchHistoryDeviceId()),
    sessionId: pickPreferredText(sanitizedItem.sessionId, sanitizedExisting?.sessionId),
    currentTime: treatAsReplayReset
      ? sanitizedItem.currentTime
      : Math.max(sanitizedItem.currentTime, sanitizedExisting?.currentTime ?? 0),
    resumeTime: treatAsReplayReset
      ? sanitizedItem.resumeTime
      : Math.max(sanitizedItem.resumeTime ?? 0, sanitizedItem.currentTime, sanitizedExisting?.resumeTime ?? 0, sanitizedExisting?.currentTime ?? 0),
    duration: Math.max(sanitizedItem.duration, sanitizedExisting?.duration ?? 0),
    progressVersion: treatAsReplayReset
      ? sanitizedItem.progressVersion
      : Math.max(sanitizedItem.progressVersion ?? 0, sanitizedExisting?.progressVersion ?? 0) || undefined,
    lastCheckpointAt: treatAsReplayReset
      ? Math.max(sanitizedItem.lastCheckpointAt ?? 0, sanitizedItem.updatedAt || 0) || undefined
      : Math.max(sanitizedItem.lastCheckpointAt ?? 0, sanitizedExisting?.lastCheckpointAt ?? 0, sanitizedItem.updatedAt || 0) || undefined,
    completedAt: treatAsReplayReset ? sanitizedItem.completedAt : sanitizedItem.completedAt || sanitizedExisting?.completedAt,
    updatedAt: sanitizedItem.updatedAt || sanitizedExisting?.updatedAt || Date.now(),
  };

  return enrichWatchHistorySnapshot(snapshot);
}

function buildFavoriteSnapshot(movie: Movie): Movie {
  const existing = getFavorites().find((item) => item.slug === movie.slug);
  return {
    ...existing,
    ...movie,
    slug: movie.slug,
    name: pickPreferredText(movie.name, existing?.name, movie.slug),
    origin_name: pickPreferredText(movie.origin_name, movie.original_name, existing?.origin_name, existing?.original_name),
    original_name: pickPreferredText(movie.original_name, movie.origin_name, existing?.original_name, existing?.origin_name),
    poster_url: pickPreferredText(movie.poster_url, existing?.poster_url, movie.thumb_url, existing?.thumb_url),
    thumb_url: pickPreferredText(movie.thumb_url, existing?.thumb_url, movie.poster_url, existing?.poster_url),
    current_episode: pickPreferredText(movie.current_episode, existing?.current_episode),
    episode_current: pickPreferredText(movie.episode_current, existing?.episode_current),
    quality: pickPreferredText(movie.quality, existing?.quality),
    lang: pickPreferredText(movie.lang, existing?.lang),
    time: pickPreferredText(movie.time, existing?.time),
    year: pickPreferredNumber(movie.year, existing?.year),
    total_episodes: pickPreferredNumber(movie.total_episodes, existing?.total_episodes),
  };
}

function mapCloudWatchRecord(record: CloudWatchRecord): ContinueWatchingItem {
  const lastCheckpointAt = coerceWatchTimestamp(record.last_checkpoint_at);
  const updatedAt = lastCheckpointAt ?? coerceWatchTimestamp(record.updated_at) ?? 0;

  return {
    movieSlug: record.movie_slug,
    canonicalMovieKey: record.canonical_movie_key || undefined,
    seasonNumber: typeof record.season_number === "number" ? record.season_number : undefined,
    movieName: record.movie_name,
    posterUrl: record.poster_url,
    thumbUrl: record.thumb_url || "",
    originName: record.origin_name || "",
    year: record.year,
    currentEpisode: record.current_episode || "",
    episodeCurrent: record.episode_current || "",
    episodeName: record.episode_name,
    episodeSlug: record.episode_slug || "",
    episodeKey: record.episode_key || resolveContinueEpisodeKey(record.episode_name, record.episode_slug),
    embedUrl: record.embed_url || "",
    m3u8Url: record.m3u8_url || "",
    mediaUrl: record.media_url || "",
    mpegtsUrl: record.mpegts_url || "",
    currentTime: coerceWatchNumber(record.current_time_seconds ?? record.current_time),
    resumeTime: coerceWatchNumber(record.resume_time_seconds ?? record.current_time_seconds ?? record.current_time),
    duration: coerceWatchNumber(record.duration_seconds ?? record.duration),
    progressSource: record.progress_source || "estimated",
    subtitleLangUsed: record.subtitle_lang_used || "",
    qualityWatched: record.quality_watched || "",
    deviceName: record.device_name || "",
    deviceId: record.device_id || "",
    sessionId: record.session_id || "",
    progressVersion: coerceWatchNumber(record.progress_version),
    lastCheckpointAt,
    completedAt: coerceWatchTimestamp(record.completed_at),
    deletedAt: coerceWatchTimestamp(record.deleted_at),
    updatedAt,
  };
}

function mapCloudFavoriteRecord(record: CloudFavoriteRecord): Movie {
  return {
    slug: record.movie_slug,
    name: record.movie_name,
    origin_name: record.origin_name || "",
    poster_url: record.poster_url || "",
    thumb_url: record.thumb_url || "",
    quality: record.quality || "",
    lang: record.lang || "",
    time: record.time || "",
    total_episodes: record.total_episodes,
    current_episode: record.current_episode || "",
    episode_current: record.episode_current || "",
    year: record.year,
  };
}

function hydrateCloudFavoriteIdentityFromLocal(cloudItems: Movie[], localItems: Movie[]): Movie[] {
  const localBySlug = new Map(localItems.map((movie) => [movie.slug, movie]));
  return cloudItems.map((cloudItem) => {
    const localItem = localBySlug.get(cloudItem.slug);
    if (!localItem) return cloudItem;
    return {
      ...cloudItem,
      tmdb: localItem.tmdb,
      canonicalMovieKey: localItem.canonicalMovieKey,
    };
  });
}

function selectAuthoritativeLocalWatchUpserts(
  localItems: ContinueWatchingItem[],
  cloudItems: ContinueWatchingItem[]
): ContinueWatchingItem[] {
  if (localItems.length === 0) return [];

  const latestCloudItemByEpisode = new Map<string, ContinueWatchingItem>();
  for (const item of cloudItems) {
    const episodeKey = item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug);
    const key = `${item.movieSlug}__${episodeKey}`;
    const existing = latestCloudItemByEpisode.get(key);
    if (!existing || shouldPreferWatchCheckpoint(item, existing)) {
      latestCloudItemByEpisode.set(key, item);
    }
  }

  return localItems.filter((item) => {
    const episodeKey = item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug);
    const latestCloudItem = latestCloudItemByEpisode.get(`${item.movieSlug}__${episodeKey}`);
    return shouldKeepAuthoritativeLocalWatchUpsert(item, latestCloudItem);
  });
}

function getWatchCheckpoint(item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime">): number {
  return Math.max(item.resumeTime ?? 0, item.currentTime);
}

function getWatchMutationTime(item: Pick<ContinueWatchingItem, "updatedAt" | "lastCheckpointAt" | "deletedAt">): number {
  return Math.max(item.deletedAt ?? 0, item.lastCheckpointAt ?? 0, item.updatedAt || 0);
}

function shouldTreatWatchCheckpointAsReplayReset(
  candidate: ContinueWatchingItem,
  baseline?: ContinueWatchingItem,
  options: WatchCheckpointCompareOptions = {}
): boolean {
  if (!baseline) return false;

  const candidateResume = getWatchCheckpoint(candidate);
  const baselineResume = getWatchCheckpoint(baseline);
  if (!(candidateResume >= 5 && candidateResume + 5 < baselineResume)) {
    return false;
  }

  const candidateSessionId = candidate.sessionId?.trim();
  const baselineSessionId = baseline.sessionId?.trim();
  if (candidateSessionId && baselineSessionId && candidateSessionId === baselineSessionId) {
    return false;
  }

  return Boolean(options.allowProgressReset);
}

function shouldPreferWatchCheckpoint(
  left: ContinueWatchingItem,
  right: ContinueWatchingItem,
  options: WatchCheckpointCompareOptions = {}
): boolean {
  if (left.deletedAt || right.deletedAt) {
    return getWatchMutationTime(left) > getWatchMutationTime(right);
  }
  if (shouldTreatWatchCheckpointAsReplayReset(right, left, options)) return false;
  if (shouldTreatWatchCheckpointAsReplayReset(left, right, options)) return true;

  const leftResume = getWatchCheckpoint(left);
  const rightResume = getWatchCheckpoint(right);
  if (Math.abs(leftResume - rightResume) > 5) return leftResume > rightResume;
  return (left.updatedAt || 0) > (right.updatedAt || 0);
}

function shouldKeepAuthoritativeLocalWatchUpsert(
  localItem: ContinueWatchingItem,
  cloudItem?: ContinueWatchingItem
): boolean {
  if (!cloudItem) return true;
  if (cloudItem.deletedAt && cloudItem.deletedAt >= getWatchMutationTime(localItem)) return false;
  if (shouldTreatWatchCheckpointAsReplayReset(localItem, cloudItem)) return true;
  if (shouldTreatWatchCheckpointAsReplayReset(cloudItem, localItem)) return false;
  const localResume = getWatchCheckpoint(localItem);
  const cloudResume = getWatchCheckpoint(cloudItem);
  if (localResume > cloudResume + 5) return true;
  if (localResume + 5 < cloudResume) return false;
  return (localItem.updatedAt || 0) > (cloudItem.updatedAt || 0);
}

function hydrateAuthoritativeCloudItemFromLocal(
  cloudItem: ContinueWatchingItem,
  localItem: ContinueWatchingItem
): ContinueWatchingItem {
  const preferLocalCheckpoint = shouldPreferWatchCheckpoint(localItem, cloudItem);
  return {
    ...localItem,
    ...cloudItem,
    posterUrl: cloudItem.posterUrl || localItem.posterUrl || "",
    thumbUrl: cloudItem.thumbUrl || localItem.thumbUrl || "",
    originName: cloudItem.originName || localItem.originName || "",
    year: cloudItem.year || localItem.year,
    currentEpisode: cloudItem.currentEpisode || localItem.currentEpisode || "",
    episodeCurrent: cloudItem.episodeCurrent || localItem.episodeCurrent || "",
    movieName: cloudItem.movieName || localItem.movieName || cloudItem.movieSlug,
    episodeKey: cloudItem.episodeKey || localItem.episodeKey || resolveContinueEpisodeKey(cloudItem.episodeName, cloudItem.episodeSlug),
    episodeSlug: cloudItem.episodeSlug || localItem.episodeSlug,
    embedUrl: cloudItem.embedUrl || localItem.embedUrl,
    m3u8Url: cloudItem.m3u8Url || localItem.m3u8Url,
    mediaUrl: cloudItem.mediaUrl || localItem.mediaUrl,
    mpegtsUrl: cloudItem.mpegtsUrl || localItem.mpegtsUrl,
    currentTime: preferLocalCheckpoint ? localItem.currentTime : cloudItem.currentTime,
    resumeTime: preferLocalCheckpoint
      ? Math.max(localItem.resumeTime ?? 0, localItem.currentTime)
      : Math.max(cloudItem.resumeTime ?? 0, cloudItem.currentTime),
    duration: Math.max(cloudItem.duration, localItem.duration),
    progressSource: preferLocalCheckpoint
      ? localItem.progressSource || cloudItem.progressSource
      : cloudItem.progressSource || localItem.progressSource,
    subtitleLangUsed: cloudItem.subtitleLangUsed || localItem.subtitleLangUsed,
    qualityWatched: cloudItem.qualityWatched || localItem.qualityWatched,
    deviceName: cloudItem.deviceName || localItem.deviceName,
    deviceId: cloudItem.deviceId || localItem.deviceId,
    sessionId: preferLocalCheckpoint
      ? localItem.sessionId || cloudItem.sessionId
      : cloudItem.sessionId || localItem.sessionId,
    progressVersion: Math.max(cloudItem.progressVersion ?? 0, localItem.progressVersion ?? 0) || undefined,
    lastCheckpointAt: Math.max(cloudItem.lastCheckpointAt ?? 0, localItem.lastCheckpointAt ?? 0) || undefined,
    completedAt: cloudItem.completedAt || localItem.completedAt,
    updatedAt: Math.max(cloudItem.updatedAt || 0, localItem.updatedAt || 0),
  };
}

function hydrateAuthoritativeCloudWatchHistory(
  cloudItems: ContinueWatchingItem[],
  localItems: ContinueWatchingItem[]
): ContinueWatchingItem[] {
  if (cloudItems.length === 0 || localItems.length === 0) return cloudItems;

  const latestLocalByEpisode = new Map<string, ContinueWatchingItem>();
  for (const item of localItems) {
    const key = getWatchHistoryOpKey(item);
    const existing = latestLocalByEpisode.get(key);
    if (!existing || shouldPreferWatchCheckpoint(item, existing)) {
      latestLocalByEpisode.set(key, item);
    }
  }

  return cloudItems.map((cloudItem) => {
    const localItem = latestLocalByEpisode.get(getWatchHistoryOpKey(cloudItem));
    return localItem ? hydrateAuthoritativeCloudItemFromLocal(cloudItem, localItem) : cloudItem;
  });
}

function mergeCloudAuthoritativeWatchHistory(
  cloudItems: ContinueWatchingItem[],
  localUpserts: ContinueWatchingItem[]
): ContinueWatchingItem[] {
  const hydratedCloudItems = hydrateAuthoritativeCloudWatchHistory(cloudItems, getContinueWatching());
  const protectedLocalItems = selectAuthoritativeLocalWatchUpserts(localUpserts, hydratedCloudItems);
  return protectedLocalItems.length > 0
    ? mergeContinueWatching(protectedLocalItems, hydratedCloudItems)
    : hydratedCloudItems;
}

function shouldRepairHydratedCloudWatchHistory(
  cloudItem: ContinueWatchingItem,
  hydratedItem: ContinueWatchingItem
): boolean {
  if (cloudItem.deletedAt) return false;
  const cloudCheckpoint = getWatchCheckpoint(cloudItem);
  const hydratedCheckpoint = getWatchCheckpoint(hydratedItem);
  if (cloudItem.duration <= 0 && hydratedItem.duration > 0) return true;
  if (cloudCheckpoint <= 0 && hydratedCheckpoint > 0) return true;
  return false;
}

function selectHydratedCloudHistoryRepairs(
  cloudItems: ContinueWatchingItem[],
  hydratedItems: ContinueWatchingItem[]
): ContinueWatchingItem[] {
  if (cloudItems.length === 0 || hydratedItems.length === 0) return [];

  const hydratedByKey = new Map<string, ContinueWatchingItem>();
  for (const item of hydratedItems) {
    hydratedByKey.set(getWatchHistoryOpKey(item), item);
  }

  return cloudItems
    .map((cloudItem) => {
      const hydratedItem = hydratedByKey.get(getWatchHistoryOpKey(cloudItem));
      return hydratedItem && shouldRepairHydratedCloudWatchHistory(cloudItem, hydratedItem)
        ? hydratedItem
        : null;
    })
    .filter((item): item is ContinueWatchingItem => Boolean(item));
}

async function repairSparseCloudWatchHistoryRows(userId: string, items: ContinueWatchingItem[]): Promise<void> {
  if (items.length === 0) return;
  const results = await Promise.allSettled(items.map((item) => pushWatchHistoryEntry(userId, item)));
  const failed = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failed) {
    registerOperationFailure("cloud-sync", failed.reason);
  }
}

async function withRetry<T>(task: () => Promise<T>, retries = 2): Promise<T> {
  let attempt = 0;
  let lastError: unknown;

  while (attempt <= retries) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
      const delayMs = 300 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }

  throw lastError;
}

export { withRetry };

export interface SyncCloudLibraryOptions {
  includeUserSettings?: boolean;
  mode?: LibrarySyncMode;
  userId?: string;
}

function getRuntimeDeviceName(): string {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "Unknown";
  }

  const userAgent = navigator.userAgent || "";
  if ("__TAURI_INTERNALS__" in window) {
    if (/android/i.test(userAgent)) return "Android";
    if (/iphone|ipad|ipod/i.test(userAgent)) return "iOS";
    return "Desktop";
  }

  return "Web";
}

function isMissingWatchIdentityColumnError(error: unknown): boolean {
  const detail = error && typeof error === "object"
    ? JSON.stringify(error)
    : String(error || "");
  return /canonical_movie_key|season_number/i.test(detail)
    && /column|schema cache|PGRST204/i.test(detail);
}

async function pushWatchHistoryEntry(userId: string, item: ContinueWatchingItem): Promise<void> {
  await withRetry(async () => {
    const snapshot = await buildWatchHistorySnapshot(item);
    const sanitizedProgress = sanitizeWatchHistoryProgressFields(snapshot);
    const payload = {
      user_id: userId,
      movie_slug: snapshot.movieSlug,
      canonical_movie_key: snapshot.canonicalMovieKey || null,
      season_number: snapshot.seasonNumber ?? null,
      movie_name: snapshot.movieName,
      poster_url: snapshot.posterUrl,
      thumb_url: snapshot.thumbUrl || "",
      origin_name: snapshot.originName || "",
      year: snapshot.year,
      current_episode: snapshot.currentEpisode || "",
      episode_current: snapshot.episodeCurrent || "",
      episode_name: snapshot.episodeName,
      episode_slug: snapshot.episodeSlug || "",
      episode_key: snapshot.episodeKey || resolveContinueEpisodeKey(snapshot.episodeName, snapshot.episodeSlug),
      embed_url: snapshot.embedUrl || "",
      m3u8_url: snapshot.m3u8Url || "",
      media_url: snapshot.mediaUrl || "",
      mpegts_url: snapshot.mpegtsUrl || "",
      current_time_seconds: sanitizedProgress.currentTime,
      resume_time_seconds: sanitizedProgress.resumeTime,
      duration_seconds: sanitizedProgress.duration,
      progress_source: item.progressSource || "estimated",
      subtitle_lang_used: snapshot.subtitleLangUsed || "",
      quality_watched: snapshot.qualityWatched || "",
      device_name: snapshot.deviceName || getRuntimeDeviceName(),
      device_id: snapshot.deviceId || getWatchHistoryDeviceId(),
      session_id: snapshot.sessionId || "",
      progress_version: sanitizedProgress.progressVersion || 0,
      last_checkpoint_at: new Date(snapshot.lastCheckpointAt || sanitizedProgress.updatedAt || Date.now()).toISOString(),
      completed_at: snapshot.completedAt ? new Date(snapshot.completedAt).toISOString() : null,
      deleted_at: null,
      updated_at: new Date(sanitizedProgress.updatedAt || Date.now()).toISOString(),
    };

    const { error } = await supabase.from("watch_history").upsert(payload, { onConflict: "user_id,movie_slug,episode_key" });
    if (!error) return;
    if (!isMissingWatchIdentityColumnError(error)) throw error;

    const legacyPayload = { ...payload } as Record<string, unknown>;
    delete legacyPayload.canonical_movie_key;
    delete legacyPayload.season_number;
    const { error: legacyError } = await supabase
      .from("watch_history")
      .upsert(legacyPayload, { onConflict: "user_id,movie_slug,episode_key" });
    if (legacyError) throw legacyError;
  });
}

async function deleteWatchHistoryEntry(
  userId: string,
  movieSlug: string,
  episodeName: string,
  episodeSlug?: string,
  deletedAt = nowIso()
): Promise<void> {
  const episodeKey = resolveContinueEpisodeKey(episodeName, episodeSlug);
  const tombstonePayload = {
    user_id: userId,
    movie_slug: movieSlug,
    movie_name: movieSlug,
    poster_url: "",
    episode_name: episodeName,
    episode_slug: episodeSlug || "",
    episode_key: episodeKey,
    current_time_seconds: 0,
    resume_time_seconds: 0,
    duration_seconds: 0,
    progress_source: "estimated",
    deleted_at: deletedAt,
    updated_at: deletedAt,
    last_checkpoint_at: deletedAt,
  };

  const { error } = await supabase
    .from("watch_history")
    .upsert(tombstonePayload, { onConflict: "user_id,movie_slug,episode_key" });

  if (error) {
    throw error;
  }
}

export interface RecordWatchProgressOptions {
  forceCloud?: boolean;
  forceKeep?: boolean;
  sessionId?: string;
  allowProgressReset?: boolean;
}

function buildCloudLibrarySyncDomainResult(
  domain: CloudSyncDomain,
  status: CloudSyncDomainStatus
): CloudLibrarySyncDomainResult {
  return {
    domain,
    status: status.phase === "failed" ? "failed" : "synced",
    pendingCount: status.pendingCount,
    lastSuccessfulSyncAt: status.lastSuccessfulSyncAt,
    error: status.lastError || undefined,
  };
}

function buildCloudLibrarySyncResult(startedAt: number, ok: boolean): CloudLibrarySyncResult {
  const snapshot = getCloudSyncStatus();
  const resolvedOk = ok && snapshot.failedDomains.length === 0;
  return {
    ok: resolvedOk,
    startedAt,
    finishedAt: Date.now(),
    lastSuccessfulSyncAt: snapshot.lastSuccessfulSyncAt,
    domains: {
      watchHistory: buildCloudLibrarySyncDomainResult("watchHistory", snapshot.domains.watchHistory),
      favorites: buildCloudLibrarySyncDomainResult("favorites", snapshot.domains.favorites),
      userSettings: buildCloudLibrarySyncDomainResult("userSettings", snapshot.domains.userSettings),
      notificationPrefs: buildCloudLibrarySyncDomainResult("notificationPrefs", snapshot.domains.notificationPrefs),
      watchlists: buildCloudLibrarySyncDomainResult("watchlists", snapshot.domains.watchlists),
    },
  };
}

export async function recordWatchProgress(
  item: ContinueWatchingItem,
  options: RecordWatchProgressOptions = {}
): Promise<void> {
  const normalizedItem = normalizeWatchHistoryItem(item, options);
  markActiveWatchProgressSession(normalizedItem);
  upsertContinueWatching(normalizedItem, {
    forceKeep: options.forceKeep,
    ...(options.allowProgressReset ? { allowProgressReset: true } : {}),
  });
  enqueueWatchHistoryUpsert(normalizedItem, options.allowProgressReset ? { allowProgressReset: true } : {});
  markWatchHistorySyncPending({
    pendingCount: getPendingWatchHistorySyncCount(),
    cloudEnabled: getWatchHistorySyncCloudEnabled(),
  });

  if (options.forceCloud) {
    await syncWatchHistoryWithCloud();
    return;
  }

  scheduleWatchHistoryOutboxFlush();
}

/** Upsert a watch-history record for the currently signed-in user */
export async function cloudUpsertWatchHistory(item: ContinueWatchingItem): Promise<void> {
  await recordWatchProgress(item, { forceCloud: true, sessionId: item.sessionId });
}

/** Fetch watch history from cloud and convert to local format */
export async function cloudGetWatchHistory(options: { userId?: string; includeDeleted?: boolean } = {}): Promise<ContinueWatchingItem[]> {
  const userId = await resolveCloudUserId(options);
  if (!userId) return [];

  const records: CloudWatchRecord[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from("watch_history")
      .select("*")
      .eq("user_id", userId)
      .order("last_checkpoint_at", { ascending: false })
      .range(from, from + WATCH_HISTORY_CLOUD_PAGE_SIZE - 1);

    if (error) throw error;
    if (!data?.length) break;

    records.push(...data as CloudWatchRecord[]);
    if (data.length < WATCH_HISTORY_CLOUD_PAGE_SIZE) break;
    from += WATCH_HISTORY_CLOUD_PAGE_SIZE;
  }

  return records
    .map((r: CloudWatchRecord) => mapCloudWatchRecord(r))
    .filter((item) => options.includeDeleted || !item.deletedAt);
}

export async function syncWatchHistoryWithCloud(options: DomainSyncOptions = {}): Promise<void> {
  let syncUserId: string | null = null;
  const cloudEnabled = getWatchHistorySyncCloudEnabled();
  try {
    const mode = resolveWatchHistorySyncMode(options.mode);
    const userId = await resolveCloudUserId(options).catch((error) => {
      throw formatCloudSyncError(error, "Không thể xác thực phiên Supabase.");
    });
    let pendingOps = readWatchHistoryPendingOps();
    syncUserId = userId;

    markWatchHistorySyncPending({
      pendingCount: pendingOps.length,
      cloudUserId: syncUserId,
      cloudEnabled,
    });

    if (!userId) {
      if (pendingOps.length === 0) return;
      throw new Error("Chưa có phiên đăng nhập Supabase để đồng bộ lịch sử xem.");
    }

    if (mode === "cloud-authoritative" && pendingOps.some((op) => op.type === "upsert-entry")) {
      const cloudItems = await cloudGetWatchHistory({ userId, includeDeleted: true });
      pendingOps = pendingOps.filter((op) => {
        if (op.type === "delete-entry") return true;
        return selectAuthoritativeLocalWatchUpserts([op.item], cloudItems).length > 0;
      });
      writeWatchHistoryPendingOps(pendingOps);
      markWatchHistorySyncPending({
        pendingCount: pendingOps.length,
        cloudUserId: userId,
        cloudEnabled,
      });
    }

    const enrichingKeys = pendingOps
      .filter((op): op is Extract<WatchHistoryPendingOp, { type: "upsert-entry" }> => op.type === "upsert-entry")
      .map((op) => op.key);
    const flushedUpsertItems: ContinueWatchingItem[] = [];
    let pendingSyncError: unknown = null;

    beginWatchHistorySync(enrichingKeys);

    if (pendingOps.length > 0) {
      const remainingOps: WatchHistoryPendingOp[] = [];
      for (const op of pendingOps) {
        try {
          if (op.type === "upsert-entry") {
            await pushWatchHistoryEntry(userId, op.item);
            flushedUpsertItems.push(op.item);
          } else {
            await deleteWatchHistoryEntry(userId, op.movieSlug, op.episodeName, op.episodeSlug, op.deletedAt);
          }
        } catch (error) {
          pendingSyncError ??= error;
          remainingOps.push(op);
        }
      }

      writeWatchHistoryPendingOps(remainingOps);
      pendingOps = remainingOps;
      if (pendingSyncError && pendingOps.length > 0) {
        failWatchHistorySync(pendingSyncError, {
          pendingCount: pendingOps.length,
          cloudUserId: userId,
          cloudEnabled,
        });
      }
    }

    if (pendingOps.length > 0) {
      const hasPendingDelete = pendingOps.some((op) => op.type === "delete-entry");
      if (!hasPendingDelete) {
        const cloudItems = protectActiveWatchProgress(await cloudGetWatchHistory({ userId }));
        const protectedUpsertItems = [
          ...flushedUpsertItems,
          ...pendingOps
            .filter((op): op is Extract<WatchHistoryPendingOp, { type: "upsert-entry" }> => op.type === "upsert-entry")
            .map((op) => op.item),
        ];
        setContinueWatching(
          mode === "cloud-authoritative"
            ? mergeCloudAuthoritativeWatchHistory(cloudItems, protectedUpsertItems)
            : mergeContinueWatching(getContinueWatching(), cloudItems)
        );
      }
      clearWatchHistoryEnrichment();
      const detail = pendingSyncError instanceof Error
        ? pendingSyncError.message
        : String((pendingSyncError as { message?: unknown } | null)?.message || "");
      throw new Error(detail
        ? `Không thể đồng bộ toàn bộ lịch sử xem lên cloud: ${detail}`
        : "Không thể đồng bộ toàn bộ lịch sử xem lên cloud.");
    }

    const cloudItems = protectActiveWatchProgress(await cloudGetWatchHistory({ userId }));
    const nextHistory =
      mode === "cloud-authoritative"
        ? mergeCloudAuthoritativeWatchHistory(cloudItems, flushedUpsertItems)
        : mergeContinueWatching(getContinueWatching(), cloudItems);
    setContinueWatching(nextHistory);
    await repairSparseCloudWatchHistoryRows(userId, selectHydratedCloudHistoryRepairs(cloudItems, nextHistory));
    completeWatchHistorySync({ cloudUserId: userId, cloudEnabled });
  } catch (error) {
    clearWatchHistoryEnrichment();
    failWatchHistorySync(error, {
      pendingCount: getPendingWatchHistorySyncCount(),
      cloudUserId: syncUserId,
      cloudEnabled,
    });
    throw error;
  }
}

export async function cloudGetLatestWatchHistoryEntry(
  movieSlug: string,
  episodeName: string,
  episodeSlug?: string,
  options: { userId?: string; episodeKey?: string } = {}
): Promise<ContinueWatchingItem | null> {
  const userId = await resolveCloudUserId(options);
  if (!userId || !movieSlug || !episodeName) return null;

  const legacyEpisodeKey = resolveContinueEpisodeKey(episodeName, episodeSlug);
  const requestedEpisodeKey = options.episodeKey || legacyEpisodeKey;
  const loadByEpisodeKey = async (episodeKey: string) => {
    const { data, error } = await supabase
      .from("watch_history")
      .select("*")
      .eq("user_id", userId)
      .eq("movie_slug", movieSlug)
      .eq("episode_key", episodeKey)
      .order("last_checkpoint_at", { ascending: false })
      .limit(5);
    if (error) throw error;
    return (data as CloudWatchRecord[] | null)?.[0] || null;
  };

  const exactRecord = await loadByEpisodeKey(requestedEpisodeKey);
  const latestRecord = exactRecord || (
    requestedEpisodeKey !== legacyEpisodeKey
      ? await loadByEpisodeKey(legacyEpisodeKey)
      : null
  );
  if (!latestRecord || latestRecord.deleted_at) return null;
  return mapCloudWatchRecord(latestRecord);
}

export async function startWatchHistoryRealtimeSync(userId?: string): Promise<void> {
  const resolvedUserId = await resolveCloudUserId({ userId });
  if (!resolvedUserId) {
    stopWatchHistoryRealtimeSync();
    return;
  }

  if (watchHistoryRealtimeChannel && watchHistoryRealtimeUserId === resolvedUserId) {
    return;
  }

  stopWatchHistoryRealtimeSync();
  watchHistoryRealtimeUserId = resolvedUserId;

  const channel = supabase
    .channel(`watch_history_realtime_${resolvedUserId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "watch_history",
        filter: `user_id=eq.${resolvedUserId}`,
      },
      () => {
        scheduleRealtimeWatchHistoryPull();
      }
    )
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        scheduleRealtimeWatchHistoryPull(20);
      }
    });

  watchHistoryRealtimeChannel = channel;
}

export function stopWatchHistoryRealtimeSync(): void {
  if (watchHistoryRealtimeDebounceTimer) {
    clearTimeout(watchHistoryRealtimeDebounceTimer);
    watchHistoryRealtimeDebounceTimer = null;
  }

  if (watchHistoryRealtimeChannel) {
    supabase.removeChannel(watchHistoryRealtimeChannel).catch(() => {
      // Không chặn UX nếu remove channel lỗi.
    });
  }

  watchHistoryRealtimeChannel = null;
  watchHistoryRealtimeUserId = "";
}

/** Remove a specific watch-history entry */
export async function cloudRemoveWatchHistory(movieSlug: string, episodeName: string, episodeSlug?: string): Promise<void> {
  if (!movieSlug || !episodeName) return;
  const cachedUserId = getCachedCloudUserId();
  if (cachedUserId) {
    enqueueWatchHistoryDelete(movieSlug, episodeName, episodeSlug);
  }
  const userId = await resolveCloudUserId();
  if (!userId) {
    return;
  }
  if (!cachedUserId) {
    enqueueWatchHistoryDelete(movieSlug, episodeName, episodeSlug);
  }

  await syncWatchHistoryWithCloud({ userId });
  setContinueWatching(
    getContinueWatching().filter((item) => !(
      item.movieSlug === movieSlug &&
      (item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)) === resolveContinueEpisodeKey(episodeName, episodeSlug)
    ))
  );
}

async function pushFavorite(userId: string, movie: Movie, updatedAt?: string): Promise<void> {
  await withRetry(async () => {
    const snapshot = buildFavoriteSnapshot(movie);
    const payload = {
      user_id: userId,
      movie_slug: snapshot.slug,
      movie_name: snapshot.name,
      origin_name: snapshot.origin_name || snapshot.original_name || "",
      poster_url: snapshot.poster_url || "",
      thumb_url: snapshot.thumb_url || "",
      current_episode: snapshot.current_episode || "",
      episode_current: snapshot.episode_current || "",
      year: snapshot.year,
      quality: snapshot.quality || "",
      lang: snapshot.lang || "",
      time: snapshot.time || "",
      total_episodes: snapshot.total_episodes,
      deleted_at: null,
      updated_at: updatedAt || nowIso(),
    };

    let { error } = await supabase.from("favorites").upsert(payload, { onConflict: "user_id,movie_slug" });
    if (
      error &&
      ["year", "quality", "lang", "time", "total_episodes"].some((column) =>
        String(error?.message || "").includes(column)
      )
    ) {
      const fallback = {
        user_id: userId,
        movie_slug: snapshot.slug,
        movie_name: snapshot.name,
        origin_name: snapshot.origin_name || snapshot.original_name || "",
        poster_url: snapshot.poster_url || "",
        thumb_url: snapshot.thumb_url || "",
        current_episode: snapshot.current_episode || "",
        episode_current: snapshot.episode_current || "",
        deleted_at: null,
        updated_at: updatedAt || nowIso(),
      };
      const retry = await supabase.from("favorites").upsert(fallback, { onConflict: "user_id,movie_slug" });
      error = retry.error;
    }
    if (error) throw error;
  });
}

async function deleteFavorite(userId: string, movieSlug: string, removedAt = nowIso()): Promise<void> {
  const { error } = await supabase
    .from("favorites")
    .upsert({
      user_id: userId,
      movie_slug: movieSlug,
      movie_name: movieSlug,
      origin_name: "",
      poster_url: "",
      thumb_url: "",
      current_episode: "",
      episode_current: "",
      deleted_at: removedAt,
      updated_at: removedAt,
    }, { onConflict: "user_id,movie_slug" });

  if (error) {
    throw error;
  }
}

export async function cloudUpsertFavorite(movie: Movie): Promise<void> {
  const userId = await resolveCloudUserId();
  if (!userId || !movie.slug) return;

  enqueueFavoriteAdd(movie);
  if (resolveLibrarySyncMode() === "cloud-authoritative") {
    await syncFavoritesWithCloud({ mode: "cloud-authoritative", userId });
  }
}

export async function cloudRemoveFavorite(movieSlug: string): Promise<void> {
  if (!movieSlug) return;
  const cachedUserId = getCachedCloudUserId();
  if (cachedUserId) {
    enqueueFavoriteRemove(movieSlug);
  }
  const userId = await resolveCloudUserId();
  if (!userId) {
    return;
  }
  if (!cachedUserId) {
    enqueueFavoriteRemove(movieSlug);
  }

  if (resolveLibrarySyncMode() === "cloud-authoritative") {
    await syncFavoritesWithCloud({ mode: "cloud-authoritative", userId });
  }
}

export async function cloudGetFavorites(options: { userId?: string } = {}): Promise<Movie[]> {
  const userId = await resolveCloudUserId(options);
  if (!userId) return [];

  try {
    const records = await fetchCloudFavoriteRecords(userId);
    return records
      .filter((record) => !isCloudFavoriteDeleted(record))
      .map((r: CloudFavoriteRecord) => mapCloudFavoriteRecord(r));
  } catch {
    return [];
  }
}

async function fetchCloudFavoriteRecords(userId: string): Promise<CloudFavoriteRecord[]> {
  const { data, error } = await supabase
    .from("favorites")
    .select("*")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(80);

  if (error) throw error;
  if (!data) return [];

  return data as CloudFavoriteRecord[];
}

export async function syncFavoritesWithCloud(options: DomainSyncOptions = {}): Promise<void> {
  const userId = await resolveCloudUserId(options);
  if (!userId) return;

  const cloudEnabled = getRuntimeStatus()?.config.cloudEnabled ?? true;
  let pendingOps = readFavoritePendingOps();
  try {
    markCloudSyncDomainPending("favorites", {
      pendingCount: pendingOps.length,
      cloudUserId: userId,
      cloudEnabled,
      retryable: true,
    });
    beginCloudSyncDomain("favorites", {
      pendingCount: pendingOps.length,
      cloudUserId: userId,
      cloudEnabled,
    });
    const cloudRecords = pendingOps.length > 0 ? await fetchCloudFavoriteRecords(userId) : [];
    const cloudRecordBySlug = new Map(cloudRecords.map((record) => [record.movie_slug, record]));
    if (pendingOps.length > 0) {
      const remainingOps: FavoritePendingOp[] = [];
      for (const op of pendingOps) {
        try {
          if (op.type === "add-favorite") {
            const cloudRecord = cloudRecordBySlug.get(op.movie.slug);
            if (cloudRecord && getCloudFavoriteMutationTime(cloudRecord) > parseIsoTimestamp(op.updatedAt)) {
              continue;
            }
            await pushFavorite(userId, op.movie, op.updatedAt || nowIso());
          } else {
            const cloudRecord = cloudRecordBySlug.get(op.movieSlug);
            if (cloudRecord && !isCloudFavoriteDeleted(cloudRecord) && parseIsoTimestamp(cloudRecord.updated_at) > parseIsoTimestamp(op.removedAt)) {
              continue;
            }
            await deleteFavorite(userId, op.movieSlug, op.removedAt || nowIso());
          }
        } catch {
          remainingOps.push(op);
        }
      }

      writeFavoritePendingOps(remainingOps);
      pendingOps = remainingOps;
    }

    if (pendingOps.length > 0) {
      failCloudSyncDomain("favorites", new Error("Không thể đồng bộ toàn bộ mục yêu thích lên cloud."), {
        pendingCount: pendingOps.length,
        cloudUserId: userId,
        cloudEnabled,
        retryable: true,
      });
      throw new Error("Không thể đồng bộ toàn bộ mục yêu thích lên cloud.");
    }

    const cloudItems = hydrateCloudFavoriteIdentityFromLocal(
      await cloudGetFavorites({ userId }),
      getFavorites(),
    );
    setFavorites(cloudItems);
    completeCloudSyncDomain("favorites", {
      pendingCount: 0,
      cloudUserId: userId,
      cloudEnabled,
    });
  } catch (error) {
    failCloudSyncDomain("favorites", error, {
      pendingCount: pendingOps.length,
      cloudUserId: userId,
      cloudEnabled,
      retryable: true,
    });
    throw error;
  }
}

export async function migrateGuestLibraryToAccount(userId: string): Promise<void> {
  if (!userId) return;

  let watchHistoryImported = false;
  if (!hasCompletedGuestImport(WATCH_HISTORY_GUEST_IMPORT_DOMAIN, userId)) {
    const guestItems = readScopedStorageValueForUser<ContinueWatchingItem[]>(CONTINUE_STORAGE_KEY, null, []);
    if (Array.isArray(guestItems) && guestItems.length > 0) {
      const mergedHistory = mergeContinueWatching(getContinueWatching(), guestItems);
      setContinueWatching(mergedHistory);
      mergedHistory.forEach((item) => {
        enqueueWatchHistoryUpsert(normalizeWatchHistoryItem(item));
      });
      markWatchHistorySyncPending({
        pendingCount: getPendingWatchHistorySyncCount(),
        cloudUserId: userId,
        cloudEnabled: getWatchHistorySyncCloudEnabled(),
      });
      try {
        await syncWatchHistoryWithCloud({ mode: "local-first", userId });
        watchHistoryImported = true;
      } catch {
        watchHistoryImported = false;
      }
    } else {
      watchHistoryImported = true;
    }
    if (watchHistoryImported) {
      markGuestImportCompleted(WATCH_HISTORY_GUEST_IMPORT_DOMAIN, userId);
    }
  }

  if (!hasCompletedGuestImport(FAVORITES_GUEST_IMPORT_DOMAIN, userId)) {
    const guestFavorites = readScopedStorageValueForUser<Movie[]>(FAVORITES_STORAGE_KEY, null, []);
    if (Array.isArray(guestFavorites) && guestFavorites.length > 0) {
      const mergedFavorites = mergeFavorites(getFavorites(), guestFavorites);
      setFavorites(mergedFavorites);
      mergedFavorites.forEach((movie) => {
        if (movie.slug) enqueueFavoriteAdd(movie);
      });
    }
    markGuestImportCompleted(FAVORITES_GUEST_IMPORT_DOMAIN, userId);
  }
}

// Điểm vào đồng bộ tổng, dùng cho login bootstrap và mở rộng tính năng mới sau này.
export async function syncCloudLibrary(options: SyncCloudLibraryOptions = {}): Promise<CloudLibrarySyncResult> {
  const { includeUserSettings = true } = options;
  const mode = resolveLibrarySyncMode(options.mode);
  const watchHistoryMode = resolveWatchHistorySyncMode(options.mode);
  const startedAt = Date.now();
  const userId = await resolveCloudUserId(options);
  if (!userId) return buildCloudLibrarySyncResult(startedAt, true);

  const results = await Promise.allSettled([
    syncWatchHistoryWithCloud({ mode: watchHistoryMode, userId }),
    syncFavoritesWithCloud({ mode, userId }),
    userId && includeUserSettings ? syncUserSettings(userId, { mode }) : Promise.resolve(),
    syncNotificationPrefsWithCloud({ userId }),
    syncWatchlistsWithCloud({ mode, userId }),
  ]);

  const rejected = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");
  if (rejected.length > 0) {
    registerOperationFailure("cloud-sync", rejected[0].reason);
    throw rejected[0].reason;
  }

  registerOperationRecovery("cloud-sync");
  return buildCloudLibrarySyncResult(startedAt, true);
}

