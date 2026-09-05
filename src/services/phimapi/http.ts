import { getOptionalEnv } from "../../lib/env";
import { CyphimRuntimeError } from "../../runtime/core/errors";

const PHIMAPI_BASE = (getOptionalEnv("VITE_PHIMAPI_BASE_URL") || "https://phimapi.com").replace(/\/+$/, "");
const PHIMAPI_BASE_CANDIDATES = Array.from(new Set([PHIMAPI_BASE, "https://phimapi.com"]));

export async function requestPhimApi<T>(path: string): Promise<T> {
  let lastError: Error | null = null;

  for (const base of PHIMAPI_BASE_CANDIDATES) {
    const url = `${base}${path}`;
    try {
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      const bodyText = await response.text();
      if (!response.ok) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-http",
          message: `PhimAPI lỗi ${response.status}`,
          context: { status: response.status, path, base },
        });
      }
      if (/^\s*</.test(bodyText)) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-html-response",
          message: "PhimAPI trả về HTML",
          context: { path, base },
        });
      }
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(bodyText) as Record<string, unknown>;
      } catch (error) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-json-response",
          message: "PhimAPI trả về JSON không hợp lệ",
          cause: error,
          context: { path, base },
        });
      }
      if (data.status === "error" || data.status === false || data.success === false) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-status-error",
          message: "PhimAPI status error",
          context: { path, base },
        });
      }
      return data as T;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }

  throw lastError || new CyphimRuntimeError({
    kind: "api",
    code: "phimapi-unreachable",
    message: "Không thể gọi PhimAPI.",
    context: { path },
  });
}
