import { invoke } from "@tauri-apps/api/core";
import { getOptionalEnv } from "../lib/env";
import { fetchWithTimeout } from "../lib/fetch-timeout";
import { CyphimRuntimeError } from "../runtime/core/errors";
import { DEFAULT_TMDB_PROXY_URL } from "../runtime/config/tmdb-proxy";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_DEV_PROXY_PREFIX = "/__cyphim_tmdb";
const inFlightRequests = new Map<string, Promise<unknown>>();

interface NativeTmdbResponse {
  status: number;
  statusText: string;
  body: unknown;
}

async function performTmdbRequest<T>(path: string): Promise<T> {
  const token = getOptionalEnv("VITE_TMDB_TOKEN");
  const workerProxyUrl = getTmdbWorkerProxyUrl(path);
  if (!token && !workerProxyUrl) {
    throw new CyphimRuntimeError({
      kind: "config",
      code: "tmdb-token-missing",
      message: "Thiếu VITE_TMDB_TOKEN hoặc VITE_TMDB_PROXY_URL trong .env",
      recoverable: true,
      context: { service: "tmdb" },
    });
  }

  const fetchTmdb = async (url: string, headers: HeadersInit) => {
    const response = await fetchWithTimeout(url, {
      headers,
    });

    if (!response.ok) {
      throw createTmdbHttpError(path, response.status, response.statusText);
    }

    return response.json() as Promise<T>;
  };

  let fallbackError: unknown;
  if (workerProxyUrl) {
    try {
      return await fetchTmdb(workerProxyUrl, { Accept: "application/json" });
    } catch (proxyError) {
      if (proxyError instanceof CyphimRuntimeError && proxyError.code === "tmdb-http") {
        throw proxyError;
      }
      fallbackError = proxyError;
    }
  }

  if (token) {
    const requestHeaders = {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    };

    try {
      return await fetchTmdb(`${TMDB_BASE}${path}`, requestHeaders);
    } catch (error) {
      if (error instanceof CyphimRuntimeError) {
        throw error;
      }
      fallbackError = error;

      const proxyPath = getTmdbDevProxyPath(path);
      if (proxyPath) {
        try {
          return await fetchTmdb(proxyPath, requestHeaders);
        } catch (proxyError) {
          if (proxyError instanceof CyphimRuntimeError && proxyError.code === "tmdb-http") {
            throw proxyError;
          }
          fallbackError = proxyError;
        }
      }
    }
  }

  if (token) {
    try {
      return await requestTmdbNative<T>(path, token);
    } catch (nativeError) {
      throw nativeError instanceof CyphimRuntimeError ? nativeError : createTmdbNetworkError(path, nativeError || fallbackError);
    }
  }

  throw createTmdbNetworkError(path, fallbackError);
}


export function requestTmdb<T>(path: string): Promise<T> {
  const existing = inFlightRequests.get(path);
  if (existing) return existing as Promise<T>;

  const request = performTmdbRequest<T>(path)
    .finally(() => {
      if (inFlightRequests.get(path) === request) {
        inFlightRequests.delete(path);
      }
    });
  inFlightRequests.set(path, request);
  return request;
}

export async function requestTmdbSchedule<T>(ids: number[]): Promise<T> {
  const origin = getTmdbScheduleWorkerOrigin();

  const params = new URLSearchParams({
    ids: ids.join(","),
    language: "vi-VN",
  });
  const response = await fetchWithTimeout(`${origin}/schedule?${params.toString()}`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw createTmdbHttpError("/schedule", response.status, response.statusText);
  }
  return response.json() as Promise<T>;
}

async function requestTmdbNative<T>(path: string, token: string): Promise<T> {
  const response = await invoke<NativeTmdbResponse>("tmdb_native_request", { path, token });
  if (response.status < 200 || response.status >= 300) {
    throw createTmdbHttpError(path, response.status, response.statusText || "Native TMDB error");
  }

  return response.body as T;
}

function createTmdbHttpError(path: string, status: number, statusText: string): CyphimRuntimeError {
  return new CyphimRuntimeError({
    kind: "api",
    code: "tmdb-http",
    message: `TMDB API lỗi ${status}: ${statusText}`,
    context: { status, path },
  });
}

function createTmdbNetworkError(path: string, error: unknown): CyphimRuntimeError {
  return new CyphimRuntimeError({
    kind: "api",
    code: "tmdb-network",
    message: "Không kết nối được TMDB. Kiểm tra DNS/mạng hoặc thử làm mới bảng xếp hạng.",
    recoverable: true,
    context: {
      path,
      reason: error instanceof Error ? error.message : String(error),
    },
  });
}

function getTmdbDevProxyPath(path: string): string | null {
  const locationLike = typeof window !== "undefined"
    ? window.location
    : typeof globalThis.location !== "undefined"
      ? globalThis.location
      : null;
  const hostname = locationLike?.hostname;
  const protocol = locationLike?.protocol;
  const isHttpDevHost = protocol === "http:" || protocol === "https:";
  const isLocalDevHost = isHttpDevHost && (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "tauri.localhost"
  );
  if (!isLocalDevHost) return null;

  return `${TMDB_DEV_PROXY_PREFIX}${path.startsWith("/") ? path : `/${path}`}`;
}

function getTmdbWorkerProxyUrl(path: string): string | null {
  const origin = getTmdbWorkerOrigin();
  if (!origin) return null;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${origin}/3${normalizedPath}`;
}

function getTmdbWorkerOrigin(): string | null {
  return getOptionalEnv("VITE_TMDB_PROXY_URL")?.trim().replace(/\/+$/, "") || DEFAULT_TMDB_PROXY_URL;
}

function getTmdbScheduleWorkerOrigin(): string {
  return getTmdbWorkerOrigin() || DEFAULT_TMDB_PROXY_URL;
}
