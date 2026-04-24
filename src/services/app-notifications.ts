import { getScopedStorageKey } from "../runtime/storage/user-scope";

const APP_NOTIFICATIONS_KEY = "cyphim_app_notifications_v1";
const APP_NOTIFICATIONS_EVENT = "cyphim:app-notifications-updated";

export type AppNotificationType = "download" | "episode";

export interface AppNotificationItem {
    id: string;
    type: AppNotificationType;
    title: string;
    message: string;
    movieSlug?: string;
    episodeName?: string;
    createdAt: number;
    read: boolean;
}

function readNotifications(): AppNotificationItem[] {
    try {
        const raw = localStorage.getItem(getScopedStorageKey(APP_NOTIFICATIONS_KEY));
        if (!raw) return [];
        return JSON.parse(raw) as AppNotificationItem[];
    } catch {
        return [];
    }
}

function writeNotifications(items: AppNotificationItem[]) {
    localStorage.setItem(getScopedStorageKey(APP_NOTIFICATIONS_KEY), JSON.stringify(items.slice(0, 80)));
    window.dispatchEvent(new CustomEvent(APP_NOTIFICATIONS_EVENT));
}

export function getAppNotifications(): AppNotificationItem[] {
    return readNotifications().sort((a, b) => b.createdAt - a.createdAt);
}

export function addAppNotification(input: Omit<AppNotificationItem, "id" | "createdAt" | "read">) {
    const items = getAppNotifications();
    const next: AppNotificationItem = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        createdAt: Date.now(),
        read: false,
        ...input,
    };
    writeNotifications([next, ...items]);
    return next;
}

export function markAppNotificationRead(id: string) {
    writeNotifications(
        getAppNotifications().map((item) => (item.id === id ? { ...item, read: true } : item))
    );
}

export function markAllAppNotificationsRead() {
    writeNotifications(getAppNotifications().map((item) => ({ ...item, read: true })));
}

export function removeAppNotification(id: string) {
    writeNotifications(getAppNotifications().filter((item) => item.id !== id));
}

export function getUnreadAppNotificationsCount(): number {
    return getAppNotifications().filter((item) => !item.read).length;
}

export function onAppNotificationsUpdated(listener: () => void): () => void {
    const onStorage = (event: StorageEvent) => {
        if (!event.key || event.key === getScopedStorageKey(APP_NOTIFICATIONS_KEY)) {
            listener();
        }
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(APP_NOTIFICATIONS_EVENT, listener);
    return () => {
        window.removeEventListener("storage", onStorage);
        window.removeEventListener(APP_NOTIFICATIONS_EVENT, listener);
    };
}
