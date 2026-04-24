import { safeLocalStorageKeys, safeLocalStorageRemove } from "./local-store";

const STORAGE_SCHEMA_KEY = "cyphim_storage_schema_v1";
const CURRENT_STORAGE_SCHEMA_VERSION = 1;

interface StorageSchemaSnapshot {
  version: number;
  updatedAt: number;
}

function readSchemaVersion(): number {
  try {
    const raw = localStorage.getItem(STORAGE_SCHEMA_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as StorageSchemaSnapshot;
    return typeof parsed.version === "number" ? parsed.version : 0;
  } catch {
    return 0;
  }
}

function writeSchemaVersion(version: number): void {
  localStorage.setItem(
    STORAGE_SCHEMA_KEY,
    JSON.stringify({
      version,
      updatedAt: Date.now(),
    } satisfies StorageSchemaSnapshot)
  );
}

function migrateToV1(): void {
  const stalePrefixes = [
    "tmdb_trending_v1",
    "tmdb_trending_section_v2_",
    "tmdb_ranking_v1_",
    "tmdb_ranking_v2_",
  ];

  const staleKeys = safeLocalStorageKeys().filter((key) =>
    stalePrefixes.some((prefix) => key.startsWith(prefix))
  );
  staleKeys.forEach((key) => safeLocalStorageRemove(key));
}

export function runStorageMigrations(): void {
  const currentVersion = readSchemaVersion();
  if (currentVersion >= CURRENT_STORAGE_SCHEMA_VERSION) return;

  for (let version = currentVersion + 1; version <= CURRENT_STORAGE_SCHEMA_VERSION; version += 1) {
    if (version === 1) {
      migrateToV1();
    }
  }

  writeSchemaVersion(CURRENT_STORAGE_SCHEMA_VERSION);
}
