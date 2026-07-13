import { afterEach, describe, expect, it, vi } from "vitest";

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauriMocks.invoke(...args),
}));

import { requestTmdb } from "./tmdb-client";

describe("requestTmdb", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    tauriMocks.invoke.mockReset();
  });

  it("falls back to the native Tauri request when release WebView fetch cannot reach TMDB", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.stubGlobal("window", { location: new URL("tauri://localhost/xep-hang") });
    tauriMocks.invoke.mockResolvedValue({
      status: 200,
      statusText: "OK",
      body: { results: [{ id: 1, title: "Native TMDB" }] },
    });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    const result = await requestTmdb<{ results: Array<{ title: string }> }>("/trending/movie/day?language=vi-VN");

    expect(result.results[0]?.title).toBe("Native TMDB");
    expect(tauriMocks.invoke).toHaveBeenCalledWith("tmdb_native_request", {
      path: "/trending/movie/day?language=vi-VN",
      token: "token",
    });
  });

  it("keeps TMDB auth errors as HTTP errors instead of hiding a bad token behind native fallback", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "bad-token");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: async () => ({}),
    } as Response);

    await expect(requestTmdb("/trending/movie/day?language=vi-VN")).rejects.toThrow("TMDB API lỗi 401: Unauthorized");
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
  });
});
