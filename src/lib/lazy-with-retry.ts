const RETRY_STORAGE_KEY_PREFIX = "cyphim:lazy-retry:";

function shouldRetryDynamicImport(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const normalized = message.toLowerCase();

  return normalized.includes("failed to fetch dynamically imported module") ||
    normalized.includes("error loading dynamically imported module") ||
    normalized.includes("importing a module script failed");
}

function buildRetryKey(key: string): string {
  return `${RETRY_STORAGE_KEY_PREFIX}${key}`;
}

function hasRetried(key: string): boolean {
  try {
    return sessionStorage.getItem(buildRetryKey(key)) === "1";
  } catch {
    return false;
  }
}

function markRetried(key: string): void {
  try {
    sessionStorage.setItem(buildRetryKey(key), "1");
  } catch {
    // Ignore sessionStorage failures and continue with reload.
  }
}

function clearRetried(key: string): void {
  try {
    sessionStorage.removeItem(buildRetryKey(key));
  } catch {
    // Ignore sessionStorage failures.
  }
}

export async function importWithRetry<T>(key: string, importer: () => Promise<T>): Promise<T> {
  try {
    const module = await importer();
    clearRetried(key);
    return module;
  } catch (error) {
    if (typeof window !== "undefined" && shouldRetryDynamicImport(error) && !hasRetried(key)) {
      markRetried(key);
      window.location.reload();
      return new Promise<T>(() => {
        // Keep the promise pending while the page is reloading.
      });
    }

    throw error;
  }
}
