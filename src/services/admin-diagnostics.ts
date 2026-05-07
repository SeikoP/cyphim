import { safeLocalStorageGet, safeLocalStorageSet } from "../runtime/storage/local-store";
import type { LogContext, LogLevel } from "../runtime/core/logger";
import type { AppRuntimeStatus } from "../runtime/status/runtime-status";
import type { CloudSyncStatusSnapshot } from "./cloud-sync-status";
import type { OfflineDownloadItem } from "./offline-downloads";

export type AdminDiagnosticSource = "runtime" | "window" | "cloud" | "offline" | "manual";

export interface AdminDiagnosticEvent {
  id: string;
  at: string;
  level: LogLevel;
  source: AdminDiagnosticSource;
  event: string;
  message: string;
  context?: LogContext;
  stack?: string;
}

export interface AdminDiagnosticBundle {
  generatedAt: string;
  huongDanGuiChoCodex: string;
  app: {
    route: string;
    userAgent: string;
  };
  runtimeStatus: AppRuntimeStatus | null;
  cloudSyncStatus: CloudSyncStatusSnapshot;
  offlineDownloads: OfflineDownloadItem[];
  diagnosticEvents: AdminDiagnosticEvent[];
}

const DIAGNOSTIC_EVENTS_KEY = "cyphim_admin_diagnostic_events_v1";
const DIAGNOSTIC_EVENTS_EVENT = "cyphim:admin-diagnostics-updated";
const MAX_DIAGNOSTIC_EVENTS = 80;

function createEventId(event: string): string {
  return `${Date.now()}_${event}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeError(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) {
    return { message: error.message, stack: error.stack };
  }
  if (typeof error === "string") {
    return { message: error };
  }
  return { message: String(error || "Unknown diagnostic event") };
}

function emitDiagnosticsUpdated(): void {
  window.dispatchEvent(new CustomEvent(DIAGNOSTIC_EVENTS_EVENT));
}

export function getAdminDiagnosticEvents(): AdminDiagnosticEvent[] {
  return safeLocalStorageGet<AdminDiagnosticEvent[]>(DIAGNOSTIC_EVENTS_KEY, []);
}

export function subscribeAdminDiagnostics(listener: () => void): () => void {
  window.addEventListener(DIAGNOSTIC_EVENTS_EVENT, listener);
  return () => window.removeEventListener(DIAGNOSTIC_EVENTS_EVENT, listener);
}

export function recordAdminDiagnosticEvent(input: {
  level: LogLevel;
  source: AdminDiagnosticSource;
  event: string;
  message?: string;
  context?: LogContext;
  error?: unknown;
}): void {
  const normalizedError = normalizeError(input.error);
  const nextEvent: AdminDiagnosticEvent = {
    id: createEventId(input.event),
    at: new Date().toISOString(),
    level: input.level,
    source: input.source,
    event: input.event,
    message: input.message || normalizedError.message,
    context: input.context,
    stack: normalizedError.stack,
  };
  const nextEvents = [nextEvent, ...getAdminDiagnosticEvents()].slice(0, MAX_DIAGNOSTIC_EVENTS);
  if (safeLocalStorageSet(DIAGNOSTIC_EVENTS_KEY, nextEvents)) {
    emitDiagnosticsUpdated();
  }
}

export function createAdminDiagnosticBundle(input: {
  runtimeStatus: AppRuntimeStatus | null;
  cloudSyncStatus: CloudSyncStatusSnapshot;
  downloads: OfflineDownloadItem[];
}): AdminDiagnosticBundle {
  return {
    generatedAt: new Date().toISOString(),
    huongDanGuiChoCodex: "Gửi toàn bộ JSON này cho Codex. Nó chứa trạng thái tầng chạy, đồng bộ đám mây, tải offline và hộp lỗi để lập kế hoạch sửa bug chính xác.",
    app: {
      route: typeof location === "undefined" ? "" : `${location.pathname}${location.hash}${location.search}`,
      userAgent: typeof navigator === "undefined" ? "unknown" : navigator.userAgent,
    },
    runtimeStatus: input.runtimeStatus,
    cloudSyncStatus: input.cloudSyncStatus,
    offlineDownloads: input.downloads,
    diagnosticEvents: getAdminDiagnosticEvents(),
  };
}
