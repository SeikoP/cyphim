import { invoke } from "@tauri-apps/api/core";
import { getOptionalEnv } from "../lib/env";
import { CyphimRuntimeError } from "../runtime/core/errors";

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_DEV_PROXY_PREFIX = "/__cyphim_tmdb";

interface NativeTmdbResponse {
  status: number;
  statusText: string;
  body: unknown;
}

export async function requestTmdb<T>(path: string): Promise<T> {
  const token = getOptionalEnv("VITE_TMDB_TOKEN");
  if (!token) {
    throw new CyphimRuntimeError({
      kind: "config",
      code: "tmdb-token-missing",
      message: "Thiếu VITE_TMDB_TOKEN trong .env",
      recoverable: true,
      context: { service: "tmdb" },
    });
  }

  const requestHeaders = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  const fetchTmdb = async (url: string) => {
    const response = await fetch(url, {
      headers: requestHeaders,
    });

    if (!response.ok) {
      throw createTmdbHttpError(path, response.status, response.statusText);
    }

    return response.json() as Promise<T>;
  };

  try {
    return await fetchTmdb(`${TMDB_BASE}${path}`);
  } catch (error) {
    if (error instanceof CyphimRuntimeError) {
      throw error;
    }

    const proxyPath = getTmdbDevProxyPath(path);
    if (proxyPath) {
      try {
        return await fetchTmdb(proxyPath);
      } catch (proxyError) {
        throw proxyError instanceof CyphimRuntimeError ? proxyError : createTmdbNetworkError(path, proxyError);
      }
    }

    try {
      return await requestTmdbNative<T>(path, token);
    } catch (nativeError) {
      throw nativeError instanceof CyphimRuntimeError ? nativeError : createTmdbNetworkError(path, nativeError || error);
    }
  }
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
