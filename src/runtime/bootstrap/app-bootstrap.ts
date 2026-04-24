import { REQUIRED_APP_ENV_KEYS } from "../../lib/env";
import { startAutoSync, stopAutoSync } from "../../services/auto-sync";
import { startEpisodeNotifier, stopEpisodeNotifier } from "../../services/episode-notifier";
import { recoverStaleOfflineDownloads } from "../../services/offline-downloads";
import { detectAppRuntimeCapabilities } from "../capabilities/app-capabilities";
import { getAppRuntimeConfig } from "../config/app-config";
import { createRuntimeStatus, setRuntimeStatus } from "../status/runtime-status";
import { runStorageMigrations } from "../storage/storage-migrations";

const STALE_CACHE_PREFIXES = [
  "tmdb_trending_v1",
  "tmdb_trending_section_v2_",
  "tmdb_ranking_v1_",
  "tmdb_ranking_v2_",
];

export interface BootstrapDiagnostics {
  showFatalError: (message: string) => void;
}

export interface BootstrapSnapshot {
  config: ReturnType<typeof getAppRuntimeConfig>;
  warningMessage: string | null;
}

function buildEnvWarning(config: ReturnType<typeof getAppRuntimeConfig>): string | null {
  if (config.missingEnvKeys.length === 0) {
    return null;
  }

  const warningMessage =
    `Thiếu biến môi trường bắt buộc: ${config.missingEnvKeys.join(", ")}. ` +
    "Ứng dụng vẫn khởi động nhưng các tính năng cloud/API có thể không hoạt động.";

  console.warn("[bootstrap]", warningMessage);
  window.__CYPHIM_BOOTSTRAP_WARNING__ = warningMessage;
  return warningMessage;
}

function clearBootstrapWarning(): void {
  delete window.__CYPHIM_BOOTSTRAP_WARNING__;
}

function publishRuntimeStatus(config: ReturnType<typeof getAppRuntimeConfig>, warningMessage: string | null): void {
  const capabilities = detectAppRuntimeCapabilities(config);
  setRuntimeStatus(createRuntimeStatus(config, capabilities, warningMessage));
}

export function initializeAppBootstrap(diagnostics: BootstrapDiagnostics): BootstrapSnapshot {
  installGlobalRuntimeDiagnostics(diagnostics);
  runStorageMigrations();
  purgeStaleTmdbCache();
  recoverStaleOfflineDownloads();

  const config = getAppRuntimeConfig();
  const warningMessage = buildEnvWarning(config);
  if (!warningMessage) {
    clearBootstrapWarning();
  }
  publishRuntimeStatus(config, warningMessage);

  return { config, warningMessage };
}

export function startAppRuntimeServices(): () => void {
  startEpisodeNotifier();
  startAutoSync();

  return () => {
    stopEpisodeNotifier();
    stopAutoSync();
  };
}

export function getRequiredEnvSummary(): string {
  return REQUIRED_APP_ENV_KEYS.join(", ");
}

function installGlobalRuntimeDiagnostics(diagnostics: BootstrapDiagnostics): void {
  window.addEventListener("error", (event) => {
    const message = event.error instanceof Error
      ? `${event.error.message}${event.filename ? ` @ ${event.filename}:${event.lineno}:${event.colno}` : ""}`
      : event.message || "Lỗi runtime không xác định.";
    console.error("[window.error]", event.error ?? event.message);
    diagnostics.showFatalError(message);
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const message = reason instanceof Error
      ? reason.message
      : typeof reason === "string"
        ? reason
        : "Promise bị reject nhưng không được xử lý.";
    console.error("[window.unhandledrejection]", reason);
    diagnostics.showFatalError(message);
  });
}

function purgeStaleTmdbCache(): void {
  try {
    const toDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && STALE_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix))) {
        toDelete.push(key);
      }
    }
    toDelete.forEach((key) => localStorage.removeItem(key));
  } catch {
    // Ignore localStorage failures during bootstrap.
  }
}
