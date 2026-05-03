import { registerOperationFailure } from "../runtime/recovery/operation-recovery";
import { syncCloudLibrary, type LibrarySyncMode } from "./cloud";
import { getCachedCloudUserId } from "./cloud-session";

const FALLBACK_SYNC_INTERVAL_MS = 5 * 60 * 1000;
const FOCUS_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
const DEFAULT_DEBOUNCE_MS = 1200;

interface CloudLibrarySyncRequest {
  includeUserSettings?: boolean;
  mode?: LibrarySyncMode;
  userId?: string;
}

let inFlightSync: Promise<void> | null = null;
let scheduledTimer: ReturnType<typeof setTimeout> | null = null;
let fallbackTimer: ReturnType<typeof setInterval> | null = null;
let lastSuccessfulSyncAt = 0;
let pendingRequest: CloudLibrarySyncRequest | null = null;

function mergeRequest(
  current: CloudLibrarySyncRequest | null,
  next: CloudLibrarySyncRequest
): CloudLibrarySyncRequest {
  return {
    mode: next.mode ?? current?.mode,
    userId: next.userId ?? current?.userId,
    includeUserSettings: Boolean(current?.includeUserSettings || next.includeUserSettings),
  };
}

export function getCloudLibrarySyncSnapshot(): {
  inFlight: boolean;
  lastSuccessfulSyncAt: number;
  scheduled: boolean;
} {
  return {
    inFlight: Boolean(inFlightSync),
    lastSuccessfulSyncAt,
    scheduled: Boolean(scheduledTimer),
  };
}

export async function syncCloudLibraryNow(request: CloudLibrarySyncRequest = {}): Promise<void> {
  pendingRequest = mergeRequest(pendingRequest, request);
  if (inFlightSync) return inFlightSync;

  const nextRequest = pendingRequest;
  pendingRequest = null;

  inFlightSync = syncCloudLibrary(nextRequest || request)
    .then(() => {
      lastSuccessfulSyncAt = Date.now();
    })
    .catch((error) => {
      registerOperationFailure("cloud-sync", error);
      throw error;
    })
    .finally(() => {
      inFlightSync = null;
      if (pendingRequest) {
        scheduleCloudLibrarySync({ delayMs: 0, ...pendingRequest });
      }
    });

  return inFlightSync;
}

export function syncCloudLibraryWhenStale(
  request: CloudLibrarySyncRequest & { staleMs?: number } = {}
): Promise<void> {
  const { staleMs = FOCUS_SYNC_COOLDOWN_MS, ...syncRequest } = request;
  const userId = syncRequest.userId || getCachedCloudUserId();
  if (!userId) return Promise.resolve();
  if (Date.now() - lastSuccessfulSyncAt < staleMs) return Promise.resolve();
  return syncCloudLibraryNow({ ...syncRequest, userId });
}

export function scheduleCloudLibrarySync(
  request: CloudLibrarySyncRequest & { delayMs?: number } = {}
): void {
  const { delayMs = DEFAULT_DEBOUNCE_MS, ...syncRequest } = request;
  const userId = syncRequest.userId || getCachedCloudUserId();
  if (!userId) return;

  pendingRequest = mergeRequest(pendingRequest, { ...syncRequest, userId });
  if (scheduledTimer) {
    clearTimeout(scheduledTimer);
  }

  scheduledTimer = setTimeout(() => {
    scheduledTimer = null;
    syncCloudLibraryNow(pendingRequest || { userId }).catch(() => {
      // Trạng thái lỗi đã được ghi ở syncCloudLibraryNow.
    });
  }, delayMs);
}

export function startCloudLibraryFallbackSync(request: CloudLibrarySyncRequest = {}): void {
  stopCloudLibraryFallbackSync();
  const userId = request.userId || getCachedCloudUserId();
  if (!userId) return;

  fallbackTimer = setInterval(() => {
    syncCloudLibraryWhenStale({
      ...request,
      userId,
      includeUserSettings: false,
      staleMs: FALLBACK_SYNC_INTERVAL_MS,
    }).catch(() => {
      // Không chặn UX nếu fallback sync lỗi tạm thời.
    });
  }, FALLBACK_SYNC_INTERVAL_MS);
}

export function stopCloudLibraryFallbackSync(): void {
  if (fallbackTimer) {
    clearInterval(fallbackTimer);
    fallbackTimer = null;
  }
  if (scheduledTimer) {
    clearTimeout(scheduledTimer);
    scheduledTimer = null;
  }
  pendingRequest = null;
}

export function resetCloudLibrarySyncSchedulerForTests(): void {
  stopCloudLibraryFallbackSync();
  inFlightSync = null;
  lastSuccessfulSyncAt = 0;
}
