export type WatchHistorySyncPolicy = "cloud-authoritative" | "local-first";

export interface WatchHistoryRecord {
  movieSlug: string;
  canonicalMovieKey?: string;
  episodeKey: string;
  episodeName: string;
  currentTime: number;
  resumeTime: number;
  duration: number;
  updatedAt: number;
  progressPercent?: number;
  completedAt?: number;
  lastCheckpointAt?: number;
  sessionId?: string;
  userId?: string;
  pendingSync?: boolean;
}

export interface WatchHistoryEvent {
  movieSlug: string;
  canonicalMovieKey?: string;
  episodeKey: string;
  episodeName: string;
  currentTime: number;
  duration: number;
  occurredAt: number;
  sessionId?: string;
  userId?: string;
  ended?: boolean;
  pendingSync?: boolean;
}

export interface NormalizedWatchProgress {
  currentTime: number;
  resumeTime: number;
  duration: number;
  progressPercent: number;
  completedAt?: number;
}

export interface WatchHistoryMergeInput {
  local: WatchHistoryRecord[];
  cloud: WatchHistoryRecord[];
  policy: WatchHistorySyncPolicy;
  failedLocalIds?: Set<string>;
}

export interface WatchHistoryMergeResult {
  records: WatchHistoryRecord[];
  pending: WatchHistoryRecord[];
}

export interface WatchHistoryResumeResult {
  status: "ready" | "empty";
  record: WatchHistoryRecord | null;
  resumeTime: number;
}

export interface WatchHistorySnapshotReadResult {
  records: WatchHistoryRecord[];
  recovered: boolean;
}

const NEAR_END_SECONDS = 15;

export function watchHistoryIdentity(item: Pick<WatchHistoryRecord, "movieSlug" | "episodeKey" | "canonicalMovieKey">): string {
  return `${item.canonicalMovieKey || item.movieSlug}::${item.episodeKey}`;
}

function hasDurableIdentity(item: Pick<WatchHistoryRecord, "movieSlug" | "episodeKey" | "canonicalMovieKey">): boolean {
  return Boolean((item.canonicalMovieKey || item.movieSlug).trim() && item.episodeKey.trim());
}

function safeNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizeWatchProgress(input: {
  currentTime: unknown;
  duration: unknown;
  occurredAt: number;
  ended?: boolean;
}): NormalizedWatchProgress {
  const duration = safeNumber(input.duration);
  const rawCurrentTime = safeNumber(input.currentTime);
  const currentTime = duration > 0 ? clamp(rawCurrentTime, 0, duration) : rawCurrentTime;
  const progressPercent = duration > 0 ? clamp((currentTime / duration) * 100, 0, 100) : 0;
  const completedAt = input.ended || (duration > 0 && duration - currentTime <= NEAR_END_SECONDS)
    ? input.occurredAt
    : undefined;

  return {
    currentTime,
    resumeTime: currentTime,
    duration,
    progressPercent,
    completedAt,
  };
}

function normalizeRecord(record: WatchHistoryRecord): WatchHistoryRecord | null {
  if (!hasDurableIdentity(record)) return null;
  const normalized = normalizeWatchProgress({
    currentTime: record.resumeTime,
    duration: record.duration,
    occurredAt: safeNumber(record.updatedAt),
    ended: Boolean(record.completedAt),
  });
  return {
    ...record,
    ...normalized,
    updatedAt: safeNumber(record.updatedAt),
    completedAt: record.completedAt ?? normalized.completedAt,
    lastCheckpointAt: record.lastCheckpointAt,
  };
}

function coercePersistedRecord(value: unknown): WatchHistoryRecord | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<WatchHistoryRecord> & { episodeSlug?: unknown };
  const movieSlug = typeof raw.movieSlug === "string" ? raw.movieSlug.trim() : "";
  const episodeKey = typeof raw.episodeKey === "string" && raw.episodeKey.trim()
    ? raw.episodeKey.trim()
    : typeof raw.episodeSlug === "string"
      ? raw.episodeSlug.trim()
      : "";
  const episodeName = typeof raw.episodeName === "string" && raw.episodeName.trim()
    ? raw.episodeName
    : episodeKey;
  const updatedAt = safeNumber(raw.updatedAt);
  const normalized = normalizeWatchProgress({
    currentTime: raw.resumeTime ?? raw.currentTime,
    duration: raw.duration,
    occurredAt: updatedAt,
    ended: Boolean(raw.completedAt),
  });
  return normalizeRecord({
    movieSlug,
    canonicalMovieKey: typeof raw.canonicalMovieKey === "string" && raw.canonicalMovieKey.trim() ? raw.canonicalMovieKey.trim() : undefined,
    episodeKey,
    episodeName,
    currentTime: normalized.currentTime,
    resumeTime: normalized.resumeTime,
    duration: normalized.duration,
    progressPercent: normalized.progressPercent,
    completedAt: typeof raw.completedAt === "number" && Number.isFinite(raw.completedAt) ? raw.completedAt : normalized.completedAt,
    lastCheckpointAt: typeof raw.lastCheckpointAt === "number" && Number.isFinite(raw.lastCheckpointAt) ? raw.lastCheckpointAt : undefined,
    updatedAt,
    sessionId: typeof raw.sessionId === "string" ? raw.sessionId : undefined,
    userId: typeof raw.userId === "string" ? raw.userId : undefined,
    pendingSync: Boolean(raw.pendingSync),
  });
}

export function readWatchHistorySnapshot(read: () => unknown): WatchHistorySnapshotReadResult {
  try {
    const raw = read();
    if (!Array.isArray(raw)) return { records: [], recovered: true };
    const records = raw
      .map(coercePersistedRecord)
      .filter((record): record is WatchHistoryRecord => Boolean(record));
    return {
      records,
      recovered: records.length !== raw.length,
    };
  } catch {
    return { records: [], recovered: true };
  }
}

function compareRecords(left: WatchHistoryRecord, right: WatchHistoryRecord, policy: WatchHistorySyncPolicy): number {
  if (left.updatedAt !== right.updatedAt) return left.updatedAt - right.updatedAt;
  if (left.resumeTime !== right.resumeTime) return left.resumeTime - right.resumeTime;
  if (left.duration !== right.duration) return left.duration - right.duration;
  if (policy === "cloud-authoritative") {
    const leftCloud = !left.pendingSync;
    const rightCloud = !right.pendingSync;
    if (leftCloud !== rightCloud) return leftCloud ? 1 : -1;
  }
  return watchHistoryIdentity(left).localeCompare(watchHistoryIdentity(right));
}

function preferRecord(
  existing: WatchHistoryRecord | undefined,
  candidate: WatchHistoryRecord,
  policy: WatchHistorySyncPolicy
): WatchHistoryRecord {
  if (!existing) return candidate;
  return compareRecords(candidate, existing, policy) >= 0 ? candidate : existing;
}

export function applyWatchHistoryEvent(
  history: WatchHistoryRecord[],
  nextEvent: WatchHistoryEvent
): WatchHistoryRecord[] {
  if (!hasDurableIdentity(nextEvent)) return history;

  const normalized = normalizeWatchProgress(nextEvent);
  const nextRecord: WatchHistoryRecord = {
    movieSlug: nextEvent.movieSlug,
    canonicalMovieKey: nextEvent.canonicalMovieKey,
    episodeKey: nextEvent.episodeKey,
    episodeName: nextEvent.episodeName,
    sessionId: nextEvent.sessionId,
    userId: nextEvent.userId,
    updatedAt: nextEvent.occurredAt,
    lastCheckpointAt: nextEvent.occurredAt,
    pendingSync: nextEvent.pendingSync ?? true,
    ...normalized,
  };

  const byIdentity = new Map<string, WatchHistoryRecord>();
  for (const record of history) {
    const normalizedRecord = normalizeRecord(record);
    if (!normalizedRecord) continue;
    byIdentity.set(watchHistoryIdentity(normalizedRecord), normalizedRecord);
  }

  const id = watchHistoryIdentity(nextRecord);
  byIdentity.set(id, preferRecord(byIdentity.get(id), nextRecord, "local-first"));
  return Array.from(byIdentity.values()).sort((left, right) => right.updatedAt - left.updatedAt);
}

export function resolveWatchHistoryResume(history: WatchHistoryRecord[]): WatchHistoryResumeResult {
  const candidates = history
    .map(normalizeRecord)
    .filter((record): record is WatchHistoryRecord => Boolean(record && record.resumeTime > 0));
  if (candidates.length === 0) {
    return { status: "empty", record: null, resumeTime: 0 };
  }

  const record = candidates.sort((left, right) => {
    if (left.updatedAt !== right.updatedAt) return right.updatedAt - left.updatedAt;
    return right.resumeTime - left.resumeTime;
  })[0];
  return { status: "ready", record, resumeTime: record.resumeTime };
}

export function mergeWatchHistories(input: WatchHistoryMergeInput): WatchHistoryMergeResult {
  const recordsByIdentity = new Map<string, WatchHistoryRecord>();
  const pending: WatchHistoryRecord[] = [];

  const ingest = (record: WatchHistoryRecord, source: "local" | "cloud") => {
    const normalized = normalizeRecord({
      ...record,
      pendingSync: source === "local" ? record.pendingSync : false,
    });
    if (!normalized) return;

    const id = watchHistoryIdentity(normalized);
    if (source === "local" && input.failedLocalIds?.has(id)) {
      const pendingRecord = { ...normalized, pendingSync: true };
      pending.push(pendingRecord);
      recordsByIdentity.set(id, preferRecord(recordsByIdentity.get(id), pendingRecord, "local-first"));
      return;
    }

    recordsByIdentity.set(id, preferRecord(recordsByIdentity.get(id), normalized, input.policy));
  };

  for (const record of input.cloud) ingest(record, "cloud");
  for (const record of input.local) ingest(record, "local");

  return {
    records: Array.from(recordsByIdentity.values()).sort((left, right) => right.updatedAt - left.updatedAt),
    pending,
  };
}
