import { REQUIRED_APP_ENV_KEYS } from "../../lib/env";
import { detectAppRuntimeCapabilities } from "../capabilities/app-capabilities";
import { getAppRuntimeConfig } from "../config/app-config";
import { runtimeLogger } from "../core/logger";
import { createRuntimeStatus, setRuntimeStatus } from "../status/runtime-status";
import { runStorageMigrations } from "../storage/storage-migrations";
import { isBenignRuntimeError } from "./benign-runtime-errors";

const STALE_CACHE_PREFIXES = [
  "tmdb_trending_v1",
  "home_trending_v1",
  "tmdb_trending_section_v2_",
  "tmdb_ranking_v1_",
  "tmdb_ranking_v2_",
  "tmdb_ranking_v3_",
  "tmdb_ranking_v4_",
];

export interface BootstrapDiagnostics {
  showFatalError: (message: string) => void;
}

export interface BootstrapSnapshot {
  config: ReturnType<typeof getAppRuntimeConfig>;
  warningMessage: string | null;
}

type RuntimeServiceCleanup = () => void;

let deferredStartupTimer: number | null = null;
let runtimeServicesCleanup: RuntimeServiceCleanup | null = null;
let deferredTasksStarted = false;

function buildEnvWarning(config: ReturnType<typeof getAppRuntimeConfig>): string | null {
  if (config.missingEnvKeys.length === 0) {
    return null;
  }

  const warningMessage =
    `Thiếu biến môi trường bắt buộc: ${config.missingEnvKeys.join(", ")}. ` +
    "Ứng dụng vẫn khởi động nhưng các tính năng cloud/API có thể không hoạt động.";

  runtimeLogger.warn("bootstrap.missing-env", { area: "bootstrap", missingEnvKeys: config.missingEnvKeys });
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

  const config = getAppRuntimeConfig();
  const warningMessage = buildEnvWarning(config);
  if (!warningMessage) {
    clearBootstrapWarning();
  }
  publishRuntimeStatus(config, warningMessage);
  scheduleDeferredBootstrapTasks(config);

  return { config, warningMessage };
}

export function startAppRuntimeServices(): () => void {
  const config = getAppRuntimeConfig();
  scheduleRuntimeServicesStart(config);

  return () => {
    if (deferredStartupTimer !== null) {
      window.clearTimeout(deferredStartupTimer);
      deferredStartupTimer = null;
    }
    runtimeServicesCleanup?.();
    runtimeServicesCleanup = null;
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
    runtimeLogger.error("window.error", event.error ?? event.message, {
      area: "bootstrap",
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
    });
    if (isBenignRuntimeError(event.error, event.message)) return;
    if (window.__CYPHIM_APP_READY__) {
      window.dispatchEvent(new CustomEvent("cyphim:runtime-error", {
        detail: { message },
      }));
      return;
    }
    diagnostics.showFatalError(message);
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const message = reason instanceof Error
      ? reason.message
      : typeof reason === "string"
        ? reason
        : "Promise bị reject nhưng không được xử lý.";
    runtimeLogger.error("window.unhandledrejection", reason, { area: "bootstrap" });
    if (isBenignRuntimeError(reason)) return;
    if (window.__CYPHIM_APP_READY__) {
      window.dispatchEvent(new CustomEvent("cyphim:runtime-error", {
        detail: { message },
      }));
      return;
    }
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

function scheduleDeferredBootstrapTasks(config: ReturnType<typeof getAppRuntimeConfig>): void {
  if (deferredTasksStarted) return;
  deferredTasksStarted = true;

  const run = async () => {
    purgeStaleTmdbCache();
    const { recoverStaleOfflineDownloads } = await import("../../services/offline-downloads");
    recoverStaleOfflineDownloads();
  };

  if (config.deferredServices && "requestIdleCallback" in window) {
    (window as Window & { requestIdleCallback: (callback: () => void, options?: { timeout: number }) => number })
      .requestIdleCallback(() => {
        void run();
      }, { timeout: 1200 });
    return;
  }

  window.setTimeout(() => {
    void run();
  }, config.deferredServices ? 600 : 50);
}

function scheduleRuntimeServicesStart(config: ReturnType<typeof getAppRuntimeConfig>): void {
  if (runtimeServicesCleanup) return;

  const start = async () => {
    if (runtimeServicesCleanup) return;

    const cleanups: RuntimeServiceCleanup[] = [];

    const [episodeNotifierModule, appUpdateModule] = await Promise.all([
      config.device !== "android"
        ? import("../../services/episode-notifier")
        : Promise.resolve(null),
      import("../updates/app-updates"),
    ]);

    if (episodeNotifierModule) {
      const { startEpisodeNotifier, stopEpisodeNotifier } = episodeNotifierModule;
      startEpisodeNotifier();
      cleanups.push(stopEpisodeNotifier);
    }

    cleanups.push(appUpdateModule.startAppUpdateChecks(config));

    runtimeServicesCleanup = () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  };

  if (config.deferredServices && "requestIdleCallback" in window) {
    (window as Window & { requestIdleCallback: (callback: () => void, options?: { timeout: number }) => number })
      .requestIdleCallback(() => {
        void start();
      }, { timeout: 1800 });
    return;
  }

  deferredStartupTimer = window.setTimeout(() => {
    void start();
  }, config.deferredServices ? 900 : 120);
}
