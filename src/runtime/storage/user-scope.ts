const ACTIVE_STORAGE_USER_KEY = "cyphim_active_storage_user_v1";
const GUEST_STORAGE_SCOPE = "guest";

export function getActiveStorageUserId(): string | null {
  try {
    const value = localStorage.getItem(ACTIVE_STORAGE_USER_KEY);
    return value && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

export function setActiveStorageUserId(userId: string | null): void {
  try {
    if (userId && userId.trim()) {
      localStorage.setItem(ACTIVE_STORAGE_USER_KEY, userId.trim());
      return;
    }
    localStorage.removeItem(ACTIVE_STORAGE_USER_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function getScopedStorageKey(baseKey: string): string {
  const activeUserId = getActiveStorageUserId();
  return `${baseKey}::${activeUserId || GUEST_STORAGE_SCOPE}`;
}
