import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTmdbRanking, getTmdbTrending, TmdbPartialRankingError } from "./api";

describe("tmdb ranking filters", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_TMDB_PROXY_URL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("uses the trending endpoint for day/week without discover filters", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    } as Response);

    await getTmdbRanking({ mediaType: "movie", timeWindow: "day" });

    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("/trending/movie/day?language=vi-VN");
  });

  it("uses discover params for sort, genre, rating and vote-count filters", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ results: [] }),
    } as Response);

    await getTmdbRanking({
      mediaType: "movie",
      region: "KR",
      year: 2026,
      sortBy: "vote_average.desc",
      genreId: "action",
      rating: 8,
      voteCount: 500,
    });

    const url = new URL(String(fetchSpy.mock.calls[0]?.[0]));
    expect(url.pathname).toBe("/3/discover/movie");
    expect(url.searchParams.get("sort_by")).toBe("vote_average.desc");
    expect(url.searchParams.get("with_origin_country")).toBe("KR");
    expect(url.searchParams.get("primary_release_year")).toBe("2026");
    expect(url.searchParams.get("with_genres")).toBe("28");
    expect(url.searchParams.get("vote_average.gte")).toBe("8");
    expect(url.searchParams.get("vote_count.gte")).toBe("500");
  });

  it("falls back to the local dev proxy when direct TMDB fetch fails", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.stubGlobal("window", { location: new URL("http://tauri.localhost/xep-hang") });
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ results: [] }),
      } as Response);

    await getTmdbRanking({ mediaType: "movie", timeWindow: "day" });

    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("https://api.themoviedb.org/3/trending/movie/day");
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain("/__cyphim_tmdb/trending/movie/day?language=vi-VN");
  });

  it("does not use the primary movie source as a ranking fallback when TMDB is unreachable", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.stubGlobal("window", { location: new URL("http://tauri.localhost/xep-hang") });
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(getTmdbRanking({ mediaType: "all", timeWindow: "week" })).rejects.toThrow("Không kết nối được TMDB");

    expect(fetchSpy.mock.calls.some((call) => String(call[0]).includes("/v1/api/"))).toBe(false);
  });

  it("surfaces the TMDB proxy error instead of using the primary movie source", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.stubGlobal("window", { location: new URL("http://tauri.localhost/") });
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: "Bad Gateway",
        json: async () => ({}),
      } as Response);

    await expect(getTmdbTrending("all", "week")).rejects.toThrow("TMDB API lỗi 502: Bad Gateway");

    expect(fetchSpy.mock.calls.some((call) => String(call[0]).includes("/v1/api/"))).toBe(false);
  });

  it("does not call the primary movie source for filtered ranking when TMDB fails", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.stubGlobal("window", { location: new URL("http://tauri.localhost/xep-hang") });
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(getTmdbRanking({ mediaType: "all", region: "KR" })).rejects.toThrow("Không kết nối được TMDB");

    expect(fetchSpy.mock.calls.some((call) => String(call[0]).includes("/v1/api/quoc-gia/han-quoc?"))).toBe(false);
  });

  it("surfaces partial all-ranking data when one TMDB discover source fails", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    const fetchSpy = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          results: [
            { id: 1, title: "Movie Result", popularity: 90, vote_average: 8, vote_count: 100, poster_path: "/movie.jpg" },
          ],
        }),
      } as Response)
      .mockRejectedValueOnce(new TypeError("TV failed"));

    let caught: unknown;
    try {
      await getTmdbRanking({ mediaType: "all", region: "KR" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(TmdbPartialRankingError);
    expect(caught).toMatchObject({
      partialResults: [
        expect.objectContaining({ title: "Movie Result", media_type: "movie" }),
      ],
      failedMediaTypes: ["tv"],
    });
    expect(fetchSpy.mock.calls.some((call) => String(call[0]).includes("/v1/api/"))).toBe(false);
  });
});
