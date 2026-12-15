import { invoke, isTauri } from "@tauri-apps/api/core";
import { getOptionalEnv } from "../../lib/env";
import { fetchWithTimeout } from "../../lib/fetch-timeout";
import { CyphimRuntimeError } from "../../runtime/core/errors";

const PHIMAPI_BASE = (getOptionalEnv("VITE_PHIMAPI_BASE_URL") || "https://phimapi.com").replace(/\/+$/, "");
const PHIMAPI_BASE_CANDIDATES = Array.from(new Set([PHIMAPI_BASE, "https://phimapi.com"]));
const inFlightRequests = new Map<string, Promise<unknown>>();

interface NativePhimApiResponse {
  status: number;
  statusText: string;
  body: unknown;
}

// Native request có header/mạng khác WebView: thử lại khi WebView bị chặn (CORS, 403, 5xx, trang HTML chặn bot),
// nhưng không thử khi API trả lỗi nghiệp vụ hoặc 404 (không tìm thấy thật).
function shouldTryNativePhimApiFallback(error: Error | null): boolean {
  if (!(error instanceof CyphimRuntimeError)) return true;
  if (error.code === "phimapi-html-response" || error.code === "phimapi-json-response") return true;
  if (error.code === "phimapi-http") {
    const status = Number(error.context.status);
    return status !== 404 && status !== 410;
  }
  return false;
}

async function performPhimApiRequest<T>(path: string): Promise<T> {
  let lastError: Error | null = null;

  for (const base of PHIMAPI_BASE_CANDIDATES) {
    const url = `${base}${path}`;
    try {
      const response = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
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

  if (isTauri() && shouldTryNativePhimApiFallback(lastError)) {
    try {
      const response = await invoke<NativePhimApiResponse>("phimapi_native_request", { path });
      if (response.status < 200 || response.status >= 300) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-http",
          message: `PhimAPI lỗi ${response.status}`,
          context: { status: response.status, path, base: PHIMAPI_BASE },
        });
      }
      if (!response.body || typeof response.body !== "object" || Array.isArray(response.body)) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-json-response",
          message: "PhimAPI trả về JSON không hợp lệ",
          context: { path, base: PHIMAPI_BASE },
        });
      }
      const data = response.body as Record<string, unknown>;
      if (data.status === "error" || data.status === false || data.success === false) {
        throw new CyphimRuntimeError({
          kind: "api",
          code: "phimapi-status-error",
          message: "PhimAPI status error",
          context: { path, base: PHIMAPI_BASE },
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


export function requestPhimApi<T>(path: string): Promise<T> {
  const existing = inFlightRequests.get(path);
  if (existing) return existing as Promise<T>;

  const request = performPhimApiRequest<T>(path)
    .finally(() => {
      if (inFlightRequests.get(path) === request) {
        inFlightRequests.delete(path);
      }
    });
  inFlightRequests.set(path, request);
  return request;
}
