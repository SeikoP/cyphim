export type RuntimeErrorKind =
  | "api"
  | "playback"
  | "source-resolve"
  | "bridge"
  | "offline"
  | "config"
  | "unknown";

export interface RuntimeErrorOptions {
  kind: RuntimeErrorKind;
  code: string;
  message: string;
  cause?: unknown;
  recoverable?: boolean;
  context?: Record<string, unknown>;
}

export class CyphimRuntimeError extends Error {
  readonly kind: RuntimeErrorKind;
  readonly code: string;
  readonly recoverable: boolean;
  readonly context: Record<string, unknown>;
  readonly cause?: unknown;

  constructor(options: RuntimeErrorOptions) {
    super(options.message);
    this.name = "CyphimRuntimeError";
    this.kind = options.kind;
    this.code = options.code;
    this.recoverable = options.recoverable ?? true;
    this.context = options.context ?? {};
    this.cause = options.cause;
  }
}

export function toRuntimeError(error: unknown, fallback: Omit<RuntimeErrorOptions, "message"> & { message?: string }): CyphimRuntimeError {
  if (error instanceof CyphimRuntimeError) {
    return error;
  }

  return new CyphimRuntimeError({
    ...fallback,
    message: error instanceof Error ? error.message : fallback.message || String(error || "Lỗi runtime không xác định."),
    cause: error,
  });
}
