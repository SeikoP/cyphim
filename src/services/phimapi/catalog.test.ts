import { afterEach, describe, expect, it, vi } from "vitest";
import { getCatalogMovies, getCategoryMovies, getHomeLatestMovies, getReleaseYears, searchMoviePage } from "./catalog";
import { searchMovies } from "./search";

afterEach(() => vi.restoreAllMocks());

describe("paginated PhimAPI search", () => {
  it("maps release years from the provider taxonomy endpoint", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ data: { items: [{ year: 2026 }, { year: 1911 }] } })));
    await expect(getReleaseYears()).resolves.toEqual([2026, 1911]);
  });

  it("reads latest home movies from the home endpoint", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ data: { items: [{ slug: "latest", name: "Latest" }] } })));
    await expect(getHomeLatestMovies()).resolves.toEqual([expect.objectContaining({ slug: "latest", name: "Latest" })]);
    expect(new URL(String(fetchSpy.mock.calls[0][0])).pathname).toBe("/v1/api/home");
  });

  it("sends all server filters and derives three pages from 130 items at 64 per page", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      status: "success",
      data: {
        items: [{ slug: "ma", name: "Ma", year: 2024 }],
        params: { pagination: { currentPage: 3, totalItems: 130, totalItemsPerPage: 64 } },
      },
    })));

    const result = await searchMoviePage("ma", 3, {
      category: "kinh-di", country: "han-quoc", year: "2014,2024",
      sortField: "year", sortType: "asc", language: "vietsub", limit: 64,
    });

    const url = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(url.pathname).toBe("/v1/api/tim-kiem");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      keyword: "ma", page: "3", category: "kinh-di", country: "han-quoc", year: "2014,2024",
      sort_field: "year", sort_type: "asc", sort_lang: "vietsub", limit: "64",
    });
    expect(url.search).toContain("year=2014%2C2024");
    expect(result.items?.[0].slug).toBe("ma");
    expect(result.pagination).toEqual({ currentPage: 3, totalPages: 3 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each([[0, "1"], [100, "64"], [3.9, "3"], [NaN, "24"]])(
    "bounds requested limit %s to %s", async (limit, expected) => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"items":[]}'));
      await searchMoviePage("ma", 1, { limit });
      expect(new URL(String(fetchSpy.mock.calls[0][0])).searchParams.get("limit")).toBe(expected);
    }
  );

  it("keeps language filtering on catalog and category browse requests", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response('{"items":[]}'));
    await getCatalogMovies("phim-bo", 1, { language: "long-tieng" });
    await getCategoryMovies("the-loai", "kinh-di", 2, { language: "thuyet-minh" });
    expect(fetchSpy.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("sort_lang")))
      .toEqual(["long-tieng", "thuyet-minh"]);
  });

  it("uses one primary limit=64 request for compatible title search", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({
      data: { items: [{ slug: "ma", name: "Ma" }] },
    })));
    expect((await searchMovies("ma")).map((movie) => movie.slug)).toEqual(["ma"]);
    expect(fetchSpy.mock.calls.map(([url]) => new URL(String(url)).search)).toEqual(["?keyword=ma&page=1&limit=64"]);
  });
});
