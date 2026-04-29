import { safeLocalStorageGet, safeLocalStorageRemove, safeLocalStorageSet } from "../runtime/storage/local-store";
import { getScopedStorageKeyForUser } from "../runtime/storage/user-scope";

const ACCOUNT_SYNC_MARKER_PREFIX = "cyphim_account_cloud_migration_v1";

export interface CloudSyncAdapter<TLocalCache, TOp> {
  loadLocalCache: () => TLocalCache;
  loadCloudSnapshot: (userId: string) => Promise<TLocalCache>;
  enqueueOp: (op: TOp) => void;
  flushPendingOps: (userId: string) => Promise<void>;
  reconcileFromCloud: (userId: string) => Promise<TLocalCache>;
}

export function readScopedStorageValueForUser<T>(baseKey: string, userId: string | null, fallback: T): T {
  return safeLocalStorageGet<T>(getScopedStorageKeyForUser(baseKey, userId), fallback);
}

export function writeScopedStorageValueForUser<T>(baseKey: string, userId: string | null, value: T): boolean {
  return safeLocalStorageSet(getScopedStorageKeyForUser(baseKey, userId), value);
}

export function removeScopedStorageValueForUser(baseKey: string, userId: string | null): boolean {
  return safeLocalStorageRemove(getScopedStorageKeyForUser(baseKey, userId));
}

function getMigrationMarkerKey(domain: string, userId: string): string {
  return `${ACCOUNT_SYNC_MARKER_PREFIX}::${domain}::${userId}`;
}

export function hasCompletedGuestImport(domain: string, userId: string): boolean {
  return readScopedStorageValueForUser<boolean>(getMigrationMarkerKey(domain, userId), null, false);
}

export function markGuestImportCompleted(domain: string, userId: string): void {
  writeScopedStorageValueForUser(getMigrationMarkerKey(domain, userId), null, true);
}
