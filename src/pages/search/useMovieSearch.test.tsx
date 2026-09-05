// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMovieSearch } from "./useMovieSearch";

function response(slug: string) {
  return new Response(JSON.stringify({ data: {
    items: [{ slug, name: slug }],
    params: { pagination: { currentPage: 3, totalItems: 130, totalItemsPerPage: 64 } },
  } }));
}

afterEach(() => vi.restoreAllMocks());

describe("useMovieSearch", () => {
  it("forwards desktop keyword filters and exposes server pagination", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(response("ma"));
    const { result } = renderHook(() => useMovieSearch("ma", 3, {
      category: "kinh-di", country: "han-quoc", year: "2014,2024",
      sortField: "year", sortType: "asc", language: "vietsub", limit: 64,
    }));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.movies[0]?.slug).toBe("ma");
    expect(result.current.totalPages).toBe(3);
    expect(result.current.error).toBe("");
    expect(Object.fromEntries(new URL(String(fetchSpy.mock.calls[0][0])).searchParams)).toEqual({
      keyword: "ma", page: "3", category: "kinh-di", country: "han-quoc", year: "2014,2024",
      sort_field: "year", sort_type: "asc", sort_lang: "vietsub", limit: "64",
    });
  });

  it("keeps newer results when an older keyword resolves last", async () => {
    let resolveOld!: (value: Response) => void;
    vi.spyOn(globalThis, "fetch").mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce(response("new"));
    const { result, rerender } = renderHook(({ keyword }) => useMovieSearch(keyword, 1), {
      initialProps: { keyword: "old" },
    });
    rerender({ keyword: "new" });
    await waitFor(() => expect(result.current.movies[0]?.slug).toBe("new"));
    await act(async () => { resolveOld(response("old")); });
    expect(result.current.movies[0]?.slug).toBe("new");
  });

  it("resets loading for an empty keyword and ignores a superseded failure", async () => {
    let rejectOld!: (reason: Error) => void;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockReturnValueOnce(new Promise((_, reject) => { rejectOld = reject; }));
    const { result, rerender } = renderHook(({ keyword }) => useMovieSearch(keyword, 1), {
      initialProps: { keyword: "old" },
    });
    expect(result.current.loading).toBe(true);
    rerender({ keyword: " " });
    await act(async () => { rejectOld(new Error("old failure")); });
    expect(result.current).toMatchObject({ movies: [], loading: false, error: "", totalPages: 1 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
