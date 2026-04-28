import { supabase } from "../lib/supabase";
import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import type { NotificationPrefs } from "../types/movie";
import { withRetry } from "./cloud";

const PREFS_STORAGE_KEY = "cyphim_notification_prefs_v1";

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

function mergeNotificationPrefs(
  local: NotificationPrefStoredState,
  cloud: NotificationPrefStoredState
): NotificationPrefStoredState {
  const freshness = comparePrefsFreshness(local, cloud);

  if (freshness > 0) {
    return normalizeNotificationPrefs({
      ...cloud,
      ...local,
      updated_at: normalizeUpdatedAt(local.updated_at),
    });
  }

  if (freshness < 0) {
    return normalizeNotificationPrefs({
      ...local,
      ...cloud,
      updated_at: normalizeUpdatedAt(cloud.updated_at),
    });
  }

  return normalizeNotificationPrefs({
    ...local,
    ...cloud,
    updated_at: normalizeUpdatedAt(cloud.updated_at) || normalizeUpdatedAt(local.updated_at),
  });
}

function getLocalStoredNotificationPrefs(): NotificationPrefStoredState {
  return normalizeNotificationPrefs(
    safeLocalStorageGet<Partial<NotificationPrefStoredState> | null>(getScopedStorageKey(PREFS_STORAGE_KEY), null)
  );
}

function setLocalStoredNotificationPrefs(value: Partial<NotificationPrefStoredState>): void {
  safeLocalStorageSet(getScopedStorageKey(PREFS_STORAGE_KEY), normalizeNotificationPrefs(value));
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
            updated_at: new Date().toISOString(),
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

export async function syncNotificationPrefsWithCloud(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const local = getLocalStoredNotificationPrefs();
  const cloud = await cloudGetNotificationPrefs(user.id);
  const merged = cloud ? mergeNotificationPrefs(local, cloud) : local;

  setLocalStoredNotificationPrefs(merged);

  const freshness = comparePrefsFreshness(local, cloud);
  const shouldWriteCloud = cloud
    ? freshness > 0 && !areNotificationPrefsEquivalent(merged, cloud)
    : getPrefsTimestamp(local) > 0;

  if (!shouldWriteCloud) {
    return;
  }

  const synced = await cloudUpsertNotificationPrefs(user.id, merged);
  if (synced) {
    setLocalStoredNotificationPrefs({
      ...merged,
      updated_at: new Date().toISOString(),
    });
  }
}

export async function updateAndSyncNotificationPref(
  key: NotificationPrefKey,
  value: boolean
): Promise<void> {
  const next = updateLocalNotificationPref(key, value);

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  cloudUpsertNotificationPrefs(user.id, next).catch(() => {
    // Không chặn UX nếu cloud lỗi.
  });
}
