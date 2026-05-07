import { getOptionalEnv } from "../../lib/env";
import { recordAdminDiagnosticEvent } from "../../services/admin-diagnostics";
import { CyphimRuntimeError, toRuntimeError, type RuntimeErrorKind } from "./errors";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogContext {
  area?: string;
  route?: string;
  mediaId?: string;
  episodeId?: string;
  sourceKind?: string;
  sessionId?: string;
  [key: string]: unknown;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

function resolveMinimumLevel(): LogLevel {
  const configured = getOptionalEnv("VITE_LOG_LEVEL");
  if (configured === "debug" || configured === "info" || configured === "warn" || configured === "error") {
    return configured;
  }
  return import.meta.env.DEV ? "debug" : "warn";
}

function shouldLog(level: LogLevel): boolean {
  return LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[resolveMinimumLevel()];
}

function normalizeContext(context?: LogContext): LogContext {
  return {
    platform: typeof navigator === "undefined" ? "unknown" : navigator.userAgent,
    ...context,
  };
}

function emit(level: LogLevel, event: string, context?: LogContext, error?: unknown): void {
  if (!shouldLog(level)) return;

  try {
    recordAdminDiagnosticEvent({
      level,
      source: "runtime",
      event,
      context,
      error,
    });
  } catch {
    // Diagnostics must never break app logging.
  }

  const payload = {
    event,
    level,
    at: new Date().toISOString(),
    context: normalizeContext(context),
  };

  if (level === "error") {
    console.error("[cyphim]", payload, error);
    return;
  }
  if (level === "warn") {
    console.warn("[cyphim]", payload);
    return;
  }
  console.warn("[cyphim]", payload);
}

export const runtimeLogger = {
  debug(event: string, context?: LogContext): void {
    emit("debug", event, context);
  },
  info(event: string, context?: LogContext): void {
    emit("info", event, context);
  },
  warn(event: string, context?: LogContext): void {
    emit("warn", event, context);
  },
  error(event: string, error: unknown, context?: LogContext): CyphimRuntimeError {
    const runtimeError = toRuntimeError(error, {
      kind: "unknown" as RuntimeErrorKind,
      code: event,
      message: "Lỗi runtime không xác định.",
      context,
    });
    emit("error", event, { ...context, code: runtimeError.code, kind: runtimeError.kind }, runtimeError);
    return runtimeError;
  },
};
