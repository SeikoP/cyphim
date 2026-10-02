// @vitest-environment jsdom

import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { searchMoviePage } from "../../services/phimapi/catalog";
import { useSeriesSeasons } from "./useSeriesSeasons";

vi.mock("../../services/phimapi/catalog", () => ({
  searchMoviePage: vi.fn(),
}));

describe("useSeriesSeasons", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(searchMoviePage).mockReset();
  });

  it("finds and sorts sibling seasons with the same TMDB TV id", async () => {
    vi.mocked(searchMoviePage).mockResolvedValue({
      items: [
        { slug: "show-season-3", name: "Show Mùa 3", tmdb: { id: 42, type: "tv", season: 3 } },
        { slug: "other", name: "Other", tmdb: { id: 99, type: "tv", season: 1 } },
        { slug: "show-season-1", name: "Show Mùa 1", tmdb: { id: 42, type: "tv", season: 1 } },
      ],
      pagination: { currentPage: 1, totalPages: 1 },
    });

    const current = {
      slug: "show-season-2",
      name: "Show Mùa 2",
      origin_name: "Show",
      tmdb: { id: 42, type: "tv" as const, season: 2 },
    };

    const { result } = renderHook(() => useSeriesSeasons(current, true));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.seasons.map((movie) => movie.tmdb?.season)).toEqual([1, 2, 3]);
    expect(searchMoviePage).toHaveBeenCalledWith("Show", 1, { limit: 64 });

    vi.mocked(searchMoviePage).mockClear();
    const { result: cachedResult } = renderHook(() => useSeriesSeasons(current, true));
    await waitFor(() => expect(cachedResult.current.loading).toBe(false));
    expect(cachedResult.current.seasons.map((movie) => movie.tmdb?.season)).toEqual([1, 2, 3]);
    expect(searchMoviePage).not.toHaveBeenCalled();
  });

  it("does not query for movies or when Android season discovery is disabled", async () => {
    vi.mocked(searchMoviePage).mockReset();
    const current = { slug: "movie", name: "Movie", tmdb: { id: 7, type: "movie" as const } };

    const { result } = renderHook(() => useSeriesSeasons(current, false));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.seasons.map((movie) => movie.slug)).toEqual(["movie"]);
    expect(searchMoviePage).not.toHaveBeenCalled();
  });
});
