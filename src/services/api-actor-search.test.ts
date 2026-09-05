import { afterEach, describe, expect, it, vi } from "vitest";
import { searchMovies } from "./phimapi/search";

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response;
}

function searchPayload(items: Array<Record<string, unknown>>) {
  return {
    data: {
      items,
      params: { pagination: { totalItems: items.length, totalItemsPerPage: 24, currentPage: 1 } },
    },
  };
}

describe("actor filmography search", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("searches credits beyond the most popular titles without actor-specific mappings", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    const olderCredits = [
      { id: 40346, title: "Thánh Bài 1: Đại Diện Ma Cao", original_title: "All For The Winner", release_date: "1990-08-18", popularity: 1.7 },
      { id: 57663, title: "Thánh Bài 2: Đao Tử", original_title: "God Of Gamblers II", release_date: "1990-12-13", popularity: 2.2 },
      { id: 53658, title: "Thánh Bài 3: Trở Lại Thượng Hải", original_title: "God Of Gamblers III: Back To Shanghai", release_date: "1991-08-21", popularity: 2.1 },
    ].map((credit) => ({ ...credit, media_type: "movie" }));
    const popularCredits = Array.from({ length: 40 }, (_, index) => ({
      id: 10_000 + index,
      title: `Popular Credit ${index}`,
      release_date: "2020-01-01",
      popularity: 100 - index,
      media_type: "movie",
    }));
    const moviesByTitle = new Map(olderCredits.map((credit) => [credit.id === 53658 ? credit.original_title : credit.title, {
      slug: `movie-${credit.id}`,
      name: credit.title,
      origin_name: credit.title,
      year: Number(credit.release_date.slice(0, 4)),
      actor: ["Stephen Chow"],
      tmdb: { id: credit.id, type: "movie" },
    }]));
    let activeCreditRequests = 0;
    let maxCreditRequests = 0;
    let firstMovieAttempts = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return jsonResponse({ results: [{ id: 57607, name: "Stephen Chow", popularity: 30, known_for_department: "Acting" }] });
      }
      if (url.pathname === "/3/person/57607") {
        return jsonResponse({ also_known_as: ["Châu Tinh Trì"] });
      }
      if (url.pathname === "/3/person/57607/combined_credits") {
        return jsonResponse({ cast: [...popularCredits, ...olderCredits] });
      }
      if (url.pathname.endsWith("/phim/alternate-source-40346")) {
        return jsonResponse({
          movie: {
            slug: "alternate-source-40346",
            name: "Đổ Thánh",
            year: 1990,
            actor: ["Stephen Chow", "Châu Tinh Trì"],
            tmdb: { id: 40346, type: "movie" },
          },
        });
      }
      if (url.pathname.includes("/v1/api/tim-kiem")) {
        const keyword = url.searchParams.get("keyword") || "";
        if (keyword === "châu tinh trì") {
          return jsonResponse(searchPayload([{
            slug: "alternate-source-40346",
            name: "Đổ Thánh",
            year: 1990,
            tmdb: { id: 40346, type: "movie" },
          }]));
        }
        const isCreditQuery = keyword.startsWith("Popular Credit") || keyword.startsWith("Thánh Bài");
        if (isCreditQuery) {
          activeCreditRequests += 1;
          maxCreditRequests = Math.max(maxCreditRequests, activeCreditRequests);
          await new Promise((resolve) => setTimeout(resolve, 1));
          activeCreditRequests -= 1;
        }
        const movie = moviesByTitle.get(keyword);
        if (keyword === "Thánh Bài 1: Đại Diện Ma Cao") {
          firstMovieAttempts += 1;
          if (firstMovieAttempts === 1) throw new TypeError("temporary source failure");
        }
        return jsonResponse(searchPayload(movie ? [movie] : []));
      }
      return jsonResponse({});
    });

    const results = await searchMovies("châu tinh trì");

    expect(results.map((movie) => String(movie.tmdb?.id))).toEqual(expect.arrayContaining([
      "40346",
      "57663",
      "53658",
    ]));
    expect(results.filter((movie) => String(movie.tmdb?.id) === "40346")).toHaveLength(1);
    expect(maxCreditRequests).toBeLessThanOrEqual(8);
  });

  it("resolves a TMDB credit by identifier before title search", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    let creditTitleSearches = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return jsonResponse({ results: [{ id: 42, name: "Exact Person", popularity: 10, known_for_department: "Acting" }] });
      }
      if (url.pathname === "/3/person/42") return jsonResponse({ also_known_as: [] });
      if (url.pathname === "/3/person/42/combined_credits") {
        return jsonResponse({ cast: [{ id: 40346, title: "Exact Credit", media_type: "movie", release_date: "2024-01-01" }] });
      }
      if (url.pathname === "/tmdb/movie/40346") {
        return jsonResponse({ movie: { slug: "exact-credit", name: "Exact Credit", tmdb: { id: 40346, type: "movie" } }, episodes: [] });
      }
      if (url.pathname === "/v1/api/tim-kiem") {
        if (url.searchParams.get("keyword") === "Exact Credit") creditTitleSearches += 1;
        return jsonResponse(searchPayload([]));
      }
      return jsonResponse({});
    });

    const results = await searchMovies("Exact Person");

    expect(results.map((movie) => movie.slug)).toContain("exact-credit");
    expect(creditTitleSearches).toBe(0);
  });
});
