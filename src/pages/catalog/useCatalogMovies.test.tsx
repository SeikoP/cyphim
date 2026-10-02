// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { searchMovies } from "../../services/phimapi/search";
import { useCatalogMovies } from "./useCatalogMovies";

vi.mock("../../services/phimapi/search", () => ({
  searchMovies: vi.fn(),
  isLikelyPersonQuery: (keyword: string) => keyword.trim().split(/\s+/).length >= 2,
}));

function response(slug: string, page = 3, totalItems = 130) {
  return new Response(JSON.stringify({ data: {
    items: [{ slug, name: slug }],
    params: { pagination: { currentPage: page, totalItems, totalItemsPerPage: 64 } },
  } }));
}

afterEach(() => vi.restoreAllMocks());

describe("useCatalogMovies", () => {
  it("uses actor-aware search for Android keyword searches", async () => {
    vi.mocked(searchMovies).mockResolvedValue([
      {
        slug: "tom-cruise-movie",
        name: "Mission: Impossible",
        actor: ["Tom Cruise"],
        searchMatchKind: "actor",
        searchMatchedPerson: "Tom Cruise",
      },
      { slug: "wrong-title", name: "Tom Cruise" },
    ]);

    const { result } = renderHook(() => useCatalogMovies({
      keyword: "Tom Cruise",
      page: 1,
      actorAwareSearch: true,
    }));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(searchMovies).toHaveBeenCalledWith("Tom Cruise", { mode: "actor" });
    expect(result.current.movies.map((movie) => movie.slug)).toEqual(["tom-cruise-movie"]);
    expect(result.current.totalPages).toBe(1);
  });

  it("forwards every keyword filter and uses the server page count without local slicing", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(response("ma"));
    const { result } = renderHook(() => useCatalogMovies({
      keyword: "ma", page: 3, listType: "phim-bo",
      filters: { category: "kinh-di", country: "han-quoc", year: "2014,2024",
        sortField: "year", sortType: "asc", language: "vietsub", limit: 64 },
    }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.movies.map((movie) => movie.slug)).toEqual(["ma"]);
    expect(result.current.totalPages).toBe(3);
    expect(result.current.error).toBe("");
    expect(Object.fromEntries(new URL(String(fetchSpy.mock.calls[0][0])).searchParams)).toEqual({
      keyword: "ma", page: "3", category: "kinh-di", country: "han-quoc", year: "2014,2024",
      sort_field: "year", sort_type: "asc", sort_lang: "vietsub", limit: "64",
    });
  });

  it("ignores an older response after a newer page finishes", async () => {
    let resolveOld!: (value: Response) => void;
    vi.spyOn(globalThis, "fetch").mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(response("new", 2, 320));
    const { result, rerender } = renderHook(({ page }) => useCatalogMovies({ keyword: "ma", page }), {
      initialProps: { page: 1 },
    });
    rerender({ page: 2 });
    await waitFor(() => expect(result.current.movies[0]?.slug).toBe("new"));
    await act(async () => { resolveOld(response("old")); });
    expect(result.current.movies[0]?.slug).toBe("new");
    expect(result.current.totalPages).toBe(5);
  });

  it("keeps category browse on its endpoint when there is no keyword", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(response("browse"));
    const { result } = renderHook(() => useCatalogMovies({ keyword: "", page: 3,
      browseSourceKey: "category:kinh-di", filters: { category: "kinh-di", country: "han-quoc" } }));
    await waitFor(() => expect(result.current.movies[0]?.slug).toBe("browse"));
    const url = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(url.pathname + url.search).toBe("/v1/api/the-loai/kinh-di?page=3&country=han-quoc");
  });

  it("clears outdated movies and page count when the latest request fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(response("old"))
      .mockRejectedValue(new Error("offline"));
    const { result, rerender } = renderHook(({ keyword }) => useCatalogMovies({ keyword, page: 1 }), {
      initialProps: { keyword: "old" },
    });
    await waitFor(() => expect(result.current.movies[0]?.slug).toBe("old"));
    rerender({ keyword: "new" });
    await waitFor(() => expect(result.current.error).toBe("offline"));
    expect(result.current.movies).toEqual([]);
    expect(result.current.totalPages).toBe(1);
    expect(result.current.loading).toBe(false);
  });
});
