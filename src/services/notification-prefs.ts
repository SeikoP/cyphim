import { supabase } from "../lib/supabase";
import { getScopedStorageKey } from "../runtime/storage/user-scope";
import type { NotificationPrefs } from "../types/movie";
import { withRetry } from "./cloud";

const PREFS_STORAGE_KEY = "cyphim_notification_prefs_v1";

export type NotificationPrefKey = keyof Omit<NotificationPrefs, "user_id" | "updated_at">;
type NotificationPrefState = Omit<NotificationPrefs, "user_id" | "updated_at">;

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefState = {
    new_episodes: true,
    trending_picks: true,
    email_digest: false,
    push_enabled: true,
};

export function getLocalNotificationPrefs(): NotificationPrefState {
    try {
        const raw = localStorage.getItem(getScopedStorageKey(PREFS_STORAGE_KEY));
        if (!raw) return DEFAULT_NOTIFICATION_PREFS;
        const parsed = JSON.parse(raw) as Partial<NotificationPrefState>;
        return { ...DEFAULT_NOTIFICATION_PREFS, ...parsed };
    }
    catch {
        return DEFAULT_NOTIFICATION_PREFS;
    }
}

export function setLocalNotificationPrefs(value: NotificationPrefState): void {
    localStorage.setItem(getScopedStorageKey(PREFS_STORAGE_KEY), JSON.stringify(value));
}

export function updateLocalNotificationPref(
    key: NotificationPrefKey,
    value: boolean
): NotificationPrefState {
    const current = getLocalNotificationPrefs();
    const next = { ...current, [key]: value };
    setLocalNotificationPrefs(next);
    return next;
}

export async function cloudGetNotificationPrefs(userId: string): Promise<NotificationPrefState | null> {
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
    delete prefs.updated_at;
    return { ...DEFAULT_NOTIFICATION_PREFS, ...(prefs as NotificationPrefState) };
}

export async function cloudUpsertNotificationPrefs(
    userId: string,
    prefs: NotificationPrefState
): Promise<boolean> {
    if (!userId) return false;

    try {
        await withRetry(async () => {
            const { error } = await supabase
                .from("notification_prefs")
                .upsert(
                    {
                        user_id: userId,
                        ...prefs,
                        updated_at: new Date().toISOString(),
                    },
                    { onConflict: "user_id" }
                );

            if (error) throw error;
        }, 2);

        return true;
    }
    catch {
        return false;
    }
}

export async function syncNotificationPrefsWithCloud(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const local = getLocalNotificationPrefs();
    const cloud = await cloudGetNotificationPrefs(user.id);
    const merged = cloud ? { ...local, ...cloud } : local;

    setLocalNotificationPrefs(merged);
    cloudUpsertNotificationPrefs(user.id, merged).catch(() => {
        // Không chặn UX nếu cloud lỗi.
    });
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
