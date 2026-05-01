import { afterEach, describe, expect, it, vi } from "vitest";
import { getTmdbRanking } from "./api";

describe("tmdb ranking filters", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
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
});
