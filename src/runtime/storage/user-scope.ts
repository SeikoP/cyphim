const ACTIVE_STORAGE_USER_KEY = "cyphim_active_storage_user_v1";
const GUEST_STORAGE_SCOPE = "guest";
const LIBRARY_UPDATED_EVENT = "cyphim:library-updated";
const APP_NOTIFICATIONS_UPDATED_EVENT = "cyphim:app-notifications-updated";

export const STORAGE_SCOPE_CHANGED_EVENT = "cyphim:storage-scope-changed";

export interface StorageScopeChangeDetail {
  userId: string | null;
  scopeId: string;
}

function normalizeStorageUserId(userId: string | null): string | null {
  return userId && userId.trim() ? userId.trim() : null;
}

export function getStorageScopeIdForUser(userId: string | null): string {
  return normalizeStorageUserId(userId) || GUEST_STORAGE_SCOPE;
}

export function getActiveStorageUserId(): string | null {
  try {
    const value = localStorage.getItem(ACTIVE_STORAGE_USER_KEY);
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

export function setActiveStorageUserId(userId: string | null): void {
  const normalizedUserId = normalizeStorageUserId(userId);
  const currentUserId = getActiveStorageUserId();
  if (currentUserId === normalizedUserId) return;

  try {
    if (normalizedUserId) {
      localStorage.setItem(ACTIVE_STORAGE_USER_KEY, normalizedUserId);
    } else {
      localStorage.removeItem(ACTIVE_STORAGE_USER_KEY);
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent<StorageScopeChangeDetail>(STORAGE_SCOPE_CHANGED_EVENT, {
        detail: {
          userId: normalizedUserId,
          scopeId: getStorageScopeIdForUser(normalizedUserId),
        },
      }));
      window.dispatchEvent(new CustomEvent(LIBRARY_UPDATED_EVENT));
      window.dispatchEvent(new CustomEvent(APP_NOTIFICATIONS_UPDATED_EVENT));
    }
  } catch {
    // Ignore storage failures.
  }
}

export function getScopedStorageKeyForUser(baseKey: string, userId: string | null): string {
  return `${baseKey}::${getStorageScopeIdForUser(userId)}`;
}

export function getScopedStorageKey(baseKey: string): string {
  return getScopedStorageKeyForUser(baseKey, getActiveStorageUserId());
}

export function subscribeToStorageScope(listener: (detail: StorageScopeChangeDetail) => void): () => void {
  const onScopeChange = (event: Event) => {
    const customEvent = event as CustomEvent<StorageScopeChangeDetail>;
    listener(customEvent.detail || {
      userId: getActiveStorageUserId(),
      scopeId: getStorageScopeIdForUser(getActiveStorageUserId()),
    });
  };

  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key === ACTIVE_STORAGE_USER_KEY) {
      const userId = getActiveStorageUserId();
      listener({
        userId,
        scopeId: getStorageScopeIdForUser(userId),
      });
    }
  };

  window.addEventListener(STORAGE_SCOPE_CHANGED_EVENT, onScopeChange);
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener(STORAGE_SCOPE_CHANGED_EVENT, onScopeChange);
    window.removeEventListener("storage", onStorage);
  };
}
