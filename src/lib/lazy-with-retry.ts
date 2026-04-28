const RETRY_STORAGE_KEY_PREFIX = "cyphim:lazy-retry:";

export class RecoverableLazyImportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = "RecoverableLazyImportError";
    if (options && "cause" in options) {
      (this as Error & { cause?: unknown }).cause = options.cause;
    }
  }
}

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
    // Ignore sessionStorage failures and continue with retry.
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
      try {
        const retryModule = await importer();
        clearRetried(key);
        return retryModule;
      } catch (retryError) {
        throw new RecoverableLazyImportError(
          retryError instanceof Error ? retryError.message : "Không thể tải lại màn hình.",
          { cause: retryError }
        );
      }
    }

    throw error;
  }
}
