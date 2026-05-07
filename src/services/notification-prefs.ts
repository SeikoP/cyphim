import { supabase } from "../lib/supabase";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import type { NotificationPrefs } from "../types/movie";
import {
  hasCompletedGuestImport,
  markGuestImportCompleted,
  readScopedStorageValueForUser,
} from "./account-sync";
import {
  beginCloudSyncDomain,
  completeCloudSyncDomain,
  failCloudSyncDomain,
  markCloudSyncDomainPending,
} from "./cloud-sync-status";
import { resolveCloudUserId } from "./cloud-session";
import { withRetry } from "./cloud";

const PREFS_STORAGE_KEY = "cyphim_notification_prefs_v1";
const PREFS_PENDING_KEY = "cyphim_notification_prefs_pending_v1";
const PREFS_GUEST_IMPORT_DOMAIN = "notification-prefs";

export type NotificationPrefKey = keyof Omit<NotificationPrefs, "user_id" | "updated_at">;
type NotificationPrefUiState = Omit<NotificationPrefs, "user_id" | "updated_at">;
type NotificationPrefStoredState = NotificationPrefUiState & Pick<NotificationPrefs, "updated_at">;

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefUiState = {
  new_episodes: true,
  trending_picks: true,
  email_digest: false,
  push_enabled: true,
};

function normalizeUpdatedAt(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

function normalizeNotificationPrefs(
  value: Partial<NotificationPrefStoredState> | null | undefined
): NotificationPrefStoredState {
  return {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...value,
    new_episodes: typeof value?.new_episodes === "boolean" ? value.new_episodes : DEFAULT_NOTIFICATION_PREFS.new_episodes,
    trending_picks: typeof value?.trending_picks === "boolean" ? value.trending_picks : DEFAULT_NOTIFICATION_PREFS.trending_picks,
    email_digest: typeof value?.email_digest === "boolean" ? value.email_digest : DEFAULT_NOTIFICATION_PREFS.email_digest,
    push_enabled: typeof value?.push_enabled === "boolean" ? value.push_enabled : DEFAULT_NOTIFICATION_PREFS.push_enabled,
    updated_at: normalizeUpdatedAt(value?.updated_at),
  };
}

function toComparablePrefs(value: Partial<NotificationPrefStoredState> | null | undefined): NotificationPrefUiState {
  const normalized = normalizeNotificationPrefs(value);
  return {
    new_episodes: normalized.new_episodes,
    trending_picks: normalized.trending_picks,
    email_digest: normalized.email_digest,
    push_enabled: normalized.push_enabled,
  };
}

function getPrefsTimestamp(value: Partial<NotificationPrefStoredState> | null | undefined): number {
  const normalized = normalizeUpdatedAt(value?.updated_at);
  return normalized ? Date.parse(normalized) : 0;
}

function comparePrefsFreshness(
  local: Partial<NotificationPrefStoredState> | null | undefined,
  cloud: Partial<NotificationPrefStoredState> | null | undefined
): number {
  const localTimestamp = getPrefsTimestamp(local);
  const cloudTimestamp = getPrefsTimestamp(cloud);

  if (localTimestamp && cloudTimestamp) {
    if (localTimestamp === cloudTimestamp) return 0;
    return localTimestamp > cloudTimestamp ? 1 : -1;
  }

  if (localTimestamp) return 1;
  if (cloudTimestamp) return -1;
  return 0;
}

function areNotificationPrefsEquivalent(
  left: Partial<NotificationPrefStoredState> | null | undefined,
  right: Partial<NotificationPrefStoredState> | null | undefined
): boolean {
  return JSON.stringify(toComparablePrefs(left)) === JSON.stringify(toComparablePrefs(right));
}

function getLocalStoredNotificationPrefs(): NotificationPrefStoredState {
  return normalizeNotificationPrefs(
    safeLocalStorageGet<Partial<NotificationPrefStoredState> | null>(getScopedStorageKey(PREFS_STORAGE_KEY), null)
  );
}

function setLocalStoredNotificationPrefs(value: Partial<NotificationPrefStoredState>): void {
  safeLocalStorageSet(getScopedStorageKey(PREFS_STORAGE_KEY), normalizeNotificationPrefs(value));
}

function getPendingNotificationPrefs(): NotificationPrefStoredState | null {
  const pending = safeLocalStorageGet<Partial<NotificationPrefStoredState> | null>(getScopedStorageKey(PREFS_PENDING_KEY), null);
  return pending ? normalizeNotificationPrefs(pending) : null;
}

export function getPendingNotificationPrefsSyncCount(): number {
  return getPendingNotificationPrefs() ? 1 : 0;
}

function setPendingNotificationPrefs(value: Partial<NotificationPrefStoredState> | null): void {
  safeLocalStorageSet(getScopedStorageKey(PREFS_PENDING_KEY), value ? normalizeNotificationPrefs(value) : null);
}

export function getLocalNotificationPrefs(): NotificationPrefUiState {
  return toComparablePrefs(getLocalStoredNotificationPrefs());
}

export function setLocalNotificationPrefs(value: NotificationPrefUiState): void {
  setLocalStoredNotificationPrefs(value);
}

export function updateLocalNotificationPref(
  key: NotificationPrefKey,
  value: boolean
): NotificationPrefUiState {
  const current = getLocalStoredNotificationPrefs();
  const next = {
    ...current,
    [key]: value,
    updated_at: new Date().toISOString(),
  };
  setLocalStoredNotificationPrefs(next);
  return toComparablePrefs(next);
}

export async function cloudGetNotificationPrefs(userId: string): Promise<NotificationPrefStoredState | null> {
  if (!userId) return null;

  const { data, error } = await supabase
    .from("notification_prefs")
    .select("*")
    .eq("user_id", userId)
    .single();

  if (error) {
    if (error.code === "PGRST116") return null;
    return null;
  }

  if (!data) return null;
  const prefs = { ...(data as NotificationPrefs) } as Partial<NotificationPrefs>;
  delete prefs.user_id;
  return normalizeNotificationPrefs(prefs as Partial<NotificationPrefStoredState>);
}

export async function cloudUpsertNotificationPrefs(
  userId: string,
  prefs: NotificationPrefUiState | NotificationPrefStoredState
): Promise<boolean> {
  if (!userId) return false;

  try {
    await withRetry(async () => {
      const { error } = await supabase
        .from("notification_prefs")
        .upsert(
          {
            user_id: userId,
            ...toComparablePrefs(prefs),
            updated_at: normalizeUpdatedAt((prefs as Partial<NotificationPrefStoredState>).updated_at) || new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );

      if (error) throw error;
    }, 2);

    return true;
  } catch {
    return false;
  }
}

export async function syncNotificationPrefsWithCloud(options: { userId?: string } = {}): Promise<void> {
  const userId = await resolveCloudUserId(options);
  if (!userId) return;

  const pending = getPendingNotificationPrefs();
  markCloudSyncDomainPending("notificationPrefs", {
    pendingCount: pending ? 1 : 0,
    cloudUserId: userId,
    cloudEnabled: true,
    retryable: true,
  });
  beginCloudSyncDomain("notificationPrefs", {
    pendingCount: pending ? 1 : 0,
    cloudUserId: userId,
    cloudEnabled: true,
  });
  const cloud = await cloudGetNotificationPrefs(userId);
  if (pending) {
    if (cloud && comparePrefsFreshness(pending, cloud) < 0) {
      setLocalStoredNotificationPrefs(cloud);
      setPendingNotificationPrefs(null);
      completeCloudSyncDomain("notificationPrefs", {
        pendingCount: 0,
        cloudUserId: userId,
        cloudEnabled: true,
      });
      return;
    }

    const synced = await cloudUpsertNotificationPrefs(userId, pending);
    if (synced) {
      setPendingNotificationPrefs(null);
      completeCloudSyncDomain("notificationPrefs", {
        pendingCount: 0,
        cloudUserId: userId,
        cloudEnabled: true,
      });
    } else {
      failCloudSyncDomain("notificationPrefs", new Error("Không thể ghi notification_prefs lên cloud."), {
        pendingCount: 1,
        cloudUserId: userId,
        cloudEnabled: true,
        retryable: true,
      });
    }
    return;
  }

  if (!cloud) {
    const local = getLocalStoredNotificationPrefs();
    if (normalizeUpdatedAt(local.updated_at)) {
      const synced = await cloudUpsertNotificationPrefs(userId, local);
      if (!synced) {
        failCloudSyncDomain("notificationPrefs", new Error("Không thể ghi notification_prefs lên cloud."), {
          pendingCount: 1,
          cloudUserId: userId,
          cloudEnabled: true,
          retryable: true,
        });
        return;
      }
    }
    completeCloudSyncDomain("notificationPrefs", {
      pendingCount: 0,
      cloudUserId: userId,
      cloudEnabled: true,
    });
    return;
  }

  const local = getLocalStoredNotificationPrefs();
  if (comparePrefsFreshness(local, cloud) > 0) {
    const synced = await cloudUpsertNotificationPrefs(userId, local);
    if (!synced) {
      failCloudSyncDomain("notificationPrefs", new Error("Không thể ghi notification_prefs lên cloud."), {
        pendingCount: 1,
        cloudUserId: userId,
        cloudEnabled: true,
        retryable: true,
      });
      return;
    }
    completeCloudSyncDomain("notificationPrefs", {
      pendingCount: 0,
      cloudUserId: userId,
      cloudEnabled: true,
    });
    return;
  }

  setLocalStoredNotificationPrefs(cloud);
  completeCloudSyncDomain("notificationPrefs", {
    pendingCount: 0,
    cloudUserId: userId,
    cloudEnabled: true,
  });
}

export async function updateAndSyncNotificationPref(
  key: NotificationPrefKey,
  value: boolean
): Promise<void> {
  const next = updateLocalNotificationPref(key, value);

  const userId = await resolveCloudUserId();
  if (!userId) return;

  setPendingNotificationPrefs({
    ...next,
    updated_at: new Date().toISOString(),
  });
  markCloudSyncDomainPending("notificationPrefs", {
    pendingCount: 1,
    cloudUserId: userId,
    cloudEnabled: true,
    retryable: true,
  });
  cloudUpsertNotificationPrefs(userId, next)
    .then((didSync) => {
      if (didSync) {
        setPendingNotificationPrefs(null);
        completeCloudSyncDomain("notificationPrefs", {
          pendingCount: 0,
          cloudUserId: userId,
          cloudEnabled: true,
        });
      } else {
        failCloudSyncDomain("notificationPrefs", new Error("Không thể ghi notification_prefs lên cloud."), {
          pendingCount: 1,
          cloudUserId: userId,
          cloudEnabled: true,
          retryable: true,
        });
      }
    })
    .catch((error) => {
      // Không chặn UX nếu cloud lỗi.
      failCloudSyncDomain("notificationPrefs", error, {
        pendingCount: 1,
        cloudUserId: userId,
        cloudEnabled: true,
        retryable: true,
      });
    });
}

export function migrateGuestNotificationPrefsToAccount(userId: string): void {
  if (!userId || hasCompletedGuestImport(PREFS_GUEST_IMPORT_DOMAIN, userId)) {
    return;
  }

  const guestPrefs = readScopedStorageValueForUser<Partial<NotificationPrefStoredState> | null>(PREFS_STORAGE_KEY, null, null);
  if (guestPrefs) {
    const currentPrefs = getLocalStoredNotificationPrefs();
    const normalizedGuestPrefs = normalizeNotificationPrefs(guestPrefs);
    const nextPrefs = comparePrefsFreshness(currentPrefs, normalizedGuestPrefs) >= 0
      ? currentPrefs
      : normalizedGuestPrefs;
    setLocalStoredNotificationPrefs(nextPrefs);
    if (!areNotificationPrefsEquivalent(nextPrefs, DEFAULT_NOTIFICATION_PREFS)) {
      setPendingNotificationPrefs(nextPrefs);
    }
  }

  markGuestImportCompleted(PREFS_GUEST_IMPORT_DOMAIN, userId);
}
