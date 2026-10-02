import { afterEach, describe, expect, it, vi } from "vitest";

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => tauriMocks.invoke(...args),
}));

import { requestTmdb, requestTmdbSchedule } from "./tmdb-client";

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

  it("uses the configured Worker proxy before direct and native fallbacks", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "bundle-token");
    vi.stubEnv("VITE_TMDB_PROXY_URL", "https://tmdb-proxy.example/");
    vi.stubGlobal("window", { location: new URL("tauri://localhost/xep-hang") });
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ id: 1 }] }),
      } as Response);

    await expect(requestTmdb<{ results: Array<{ id: number }> }>("/trending/all/week?language=vi-VN"))
      .resolves.toEqual({ results: [{ id: 1 }] });

    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "https://tmdb-proxy.example/3/trending/all/week?language=vi-VN",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
  });

  it("uses the deployed Worker by default before the Vite proxy", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "bundle-token");
    vi.stubGlobal("window", { location: new URL("http://localhost:1420/xep-hang") });
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [{ id: 1 }] }),
      } as Response);

    await expect(requestTmdb<{ results: Array<{ id: number }> }>("/trending/tv/week?language=vi-VN"))
      .resolves.toEqual({ results: [{ id: 1 }] });

    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      "https://cyphim-tmdb-proxy.cyphim-app.workers.dev/3/trending/tv/week?language=vi-VN",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("/__cyphim_tmdb/"),
      expect.anything(),
    );
  });

  it("uses the Worker proxy without a TMDB token in the app", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "");
    vi.stubEnv("VITE_TMDB_PROXY_URL", "https://tmdb-proxy.example");
    vi.stubGlobal("window", { location: new URL("tauri://localhost/xep-hang") });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ id: 1 }] }),
    } as Response);

    await expect(requestTmdb<{ results: Array<{ id: number }> }>("/trending/all/week"))
      .resolves.toEqual({ results: [{ id: 1 }] });

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://tmdb-proxy.example/3/trending/all/week",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
    expect(tauriMocks.invoke).not.toHaveBeenCalled();
  });

  it("sends personal schedule requests to the Worker batch endpoint", async () => {
    vi.stubEnv("VITE_TMDB_PROXY_URL", "https://tmdb-proxy.example/");
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    } as Response);

    await expect(requestTmdbSchedule([296206, 42])).resolves.toEqual({ results: [] });
    expect(fetch).toHaveBeenCalledWith(
      "https://tmdb-proxy.example/schedule?ids=296206%2C42&language=vi-VN",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
  });

  it("uses the deployed Worker as the schedule fallback when no build variable exists", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    } as Response);

    await expect(requestTmdbSchedule([296206])).resolves.toEqual({ results: [] });
    expect(fetch).toHaveBeenCalledWith(
      "https://cyphim-tmdb-proxy.cyphim-app.workers.dev/schedule?ids=296206&language=vi-VN",
      expect.objectContaining({ headers: { Accept: "application/json" } }),
    );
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
  it("deduplicates concurrent TMDB requests for the same path", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "");
    vi.stubEnv("VITE_TMDB_PROXY_URL", "https://tmdb-proxy.example");
    let resolveFetch: ((value: Response) => void) | undefined;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    }));

    const first = requestTmdb<{ results: Array<{ id: number }> }>("/trending/all/day");
    const second = requestTmdb<{ results: Array<{ id: number }> }>("/trending/all/day");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolveFetch?.({
      ok: true,
      json: async () => ({ results: [{ id: 7 }] }),
    } as Response);

    await expect(Promise.all([first, second])).resolves.toEqual([
      { results: [{ id: 7 }] },
      { results: [{ id: 7 }] },
    ]);
  });
});
