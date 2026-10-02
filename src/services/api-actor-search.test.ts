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

  it("bounds PhimAPI requests for actors with large filmographies", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    let phimApiRequests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return jsonResponse({ results: [{ id: 500, name: "Busy Actor", popularity: 30, known_for_department: "Acting" }] });
      }
      if (url.pathname === "/3/person/500") return jsonResponse({ also_known_as: [] });
      if (url.pathname === "/3/person/500/combined_credits") {
        return jsonResponse({ cast: Array.from({ length: 100 }, (_, index) => ({
          id: 20_000 + index,
          title: `Credit ${index}`,
          popularity: 100 - index,
          media_type: "movie",
        })) });
      }
      phimApiRequests += 1;
      if (url.pathname === "/tmdb/movie/20000") {
        return jsonResponse({ movie: { slug: "credit-0", name: "Credit 0", tmdb: { id: 20_000, type: "movie" } } });
      }
      return jsonResponse(searchPayload([]));
    });

    const results = await searchMovies("Busy Actor");

    expect(results.map((movie) => movie.slug)).toContain("credit-0");
    expect(phimApiRequests).toBeLessThanOrEqual(60);
  });

  it("prefers an exact movie title unless actor mode is explicit", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return jsonResponse({ results: [{ id: 42, name: "Shared Name", popularity: 10, known_for_department: "Acting" }] });
      }
      if (url.pathname === "/3/person/42") return jsonResponse({ also_known_as: [] });
      if (url.pathname === "/3/person/42/combined_credits") {
        return jsonResponse({ cast: [{ id: 99, title: "Actor Credit", media_type: "movie", popularity: 10 }] });
      }
      if (url.pathname === "/tmdb/movie/99") {
        return jsonResponse({ movie: { slug: "actor-credit", name: "Actor Credit", tmdb: { id: 99, type: "movie" } } });
      }
      if (url.pathname === "/v1/api/tim-kiem" && url.searchParams.get("keyword") === "Shared Name") {
        return jsonResponse(searchPayload([{ slug: "direct-title", name: "Shared Name" }]));
      }
      return jsonResponse(searchPayload([]));
    });

    const autoResults = await searchMovies("Shared Name");
    const actorResults = await searchMovies("Shared Name", { mode: "actor" });

    expect(autoResults.map((movie) => movie.slug)).toEqual(["direct-title"]);
    expect(actorResults.map((movie) => movie.slug)).toContain("actor-credit");
  });

  it("excludes self and guest appearances from an actor filmography", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return jsonResponse({ results: [{ id: 42, name: "Tom Cruise", popularity: 10, known_for_department: "Acting" }] });
      }
      if (url.pathname === "/3/person/42") return jsonResponse({ also_known_as: [] });
      if (url.pathname === "/3/person/42/combined_credits") {
        return jsonResponse({ cast: [
          { id: 100, title: "Real Film", media_type: "movie", character: "Hero", popularity: 10 },
          { id: 101, name: "Conan", media_type: "tv", character: "Self - Guest", popularity: 100 },
        ] });
      }
      if (url.pathname === "/tmdb/movie/100") {
        return jsonResponse({ movie: { slug: "real-film", name: "Real Film", tmdb: { id: 100, type: "movie" } } });
      }
      if (url.pathname === "/v1/api/tim-kiem") return jsonResponse(searchPayload([]));
      return jsonResponse({});
    });

    const results = await searchMovies("Tom Cruise");

    expect(results.map((movie) => movie.slug)).toEqual(["real-film"]);
  });

  it("does not let an unrelated TMDB person hijack an exact movie-title search", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    let creditRequests = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return jsonResponse({ results: [{ id: 700, name: "Love Lee", popularity: 99, known_for_department: "Acting" }] });
      }
      if (url.pathname === "/3/person/700") {
        return jsonResponse({ also_known_as: ["Lee Love"] });
      }
      if (url.pathname === "/3/person/700/combined_credits") {
        creditRequests += 1;
        return jsonResponse({ cast: [{ id: 701, title: "Wrong Actor Film", media_type: "movie" }] });
      }
      if (url.pathname === "/v1/api/tim-kiem") {
        return jsonResponse(searchPayload([{
          slug: "in-the-mood-for-love",
          name: "In the Mood for Love",
          origin_name: "In the Mood for Love",
          year: 2000,
        }]));
      }
      return jsonResponse({});
    });

    const results = await searchMovies("In the Mood for Love");

    expect(results.map((movie) => movie.slug)).toEqual(["in-the-mood-for-love"]);
    expect(creditRequests).toBe(0);
  });


  it("uses an exact TMDB person id from movie detail instead of guessing by name", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    let personSearchRequests = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        personSearchRequests += 1;
        return jsonResponse({ results: [] });
      }
      if (url.pathname === "/3/person/777") {
        return jsonResponse({
          id: 777,
          name: "Hyun Bin",
          also_known_as: ["현빈"],
          known_for_department: "Acting",
          popularity: 30,
        });
      }
      if (url.pathname === "/3/person/777/combined_credits") {
        return jsonResponse({
          cast: [
            { id: 501, title: "Actor Film", media_type: "movie", character: "Lead", popularity: 10 },
            { id: 502, name: "Actor Series", media_type: "tv", character: "Lead", popularity: 9 },
          ],
        });
      }
      if (url.pathname === "/tmdb/movie/501") {
        return jsonResponse({
          movie: { slug: "actor-film", name: "Actor Film", tmdb: { id: 501, type: "movie" } },
          episodes: [],
        });
      }
      if (url.pathname === "/tmdb/tv/502") {
        return jsonResponse({
          movie: { slug: "actor-series", name: "Actor Series", tmdb: { id: 502, type: "tv", season: 1 } },
          episodes: [],
        });
      }
      if (url.pathname.includes("/v1/api/tim-kiem")) return jsonResponse(searchPayload([]));
      return jsonResponse({});
    });

    const results = await searchMovies("Hyun Bin", { mode: "actor", personId: 777 });

    expect(personSearchRequests).toBe(0);
    expect(results.map((movie) => movie.slug)).toEqual(expect.arrayContaining(["actor-film", "actor-series"]));
    expect(results.every((movie) => movie.searchMatchKind === "actor")).toBe(true);
    expect(results.every((movie) => movie.searchMatchedPerson === "Hyun Bin")).toBe(true);
  });

  it("prefers an exact actor-name candidate over a more popular partial match", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return jsonResponse({
          results: [
            { id: 10, name: "Alex Kim", popularity: 4, known_for_department: "Acting" },
            { id: 20, name: "Alex Kimson", popularity: 100, known_for_department: "Acting" },
          ],
        });
      }
      if (url.pathname === "/3/person/10") {
        return jsonResponse({ id: 10, name: "Alex Kim", also_known_as: [], known_for_department: "Acting" });
      }
      if (url.pathname === "/3/person/10/combined_credits") {
        return jsonResponse({
          cast: [{ id: 601, title: "Exact Actor Film", media_type: "movie", character: "Lead" }],
        });
      }
      if (url.pathname === "/tmdb/movie/601") {
        return jsonResponse({
          movie: { slug: "exact-actor-film", name: "Exact Actor Film", tmdb: { id: 601, type: "movie" } },
          episodes: [],
        });
      }
      if (url.pathname.startsWith("/3/person/20")) {
        throw new Error("wrong person should not be selected");
      }
      if (url.pathname.includes("/v1/api/tim-kiem")) return jsonResponse(searchPayload([]));
      return jsonResponse({});
    });

    const results = await searchMovies("Alex Kim", { mode: "actor" });

    expect(results.map((movie) => movie.slug)).toContain("exact-actor-film");
  });

  it("preserves separate TV seasons that share the same TMDB series id", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") return jsonResponse({ results: [] });
      if (url.pathname === "/v1/api/tim-kiem") {
        return jsonResponse(searchPayload([
          {
            slug: "series-name-season-1",
            name: "Series Name Season 1",
            origin_name: "Series Name",
            tmdb: { id: 900, type: "tv", season: 1 },
          },
          {
            slug: "series-name-season-2",
            name: "Series Name Season 2",
            origin_name: "Series Name",
            tmdb: { id: 900, type: "tv", season: 2 },
          },
        ]));
      }
      return jsonResponse({});
    });

    const results = await searchMovies("Series Name");

    expect(results.map((movie) => movie.slug)).toEqual(expect.arrayContaining([
      "series-name-season-1",
      "series-name-season-2",
    ]));
    expect(results).toHaveLength(2);
  });

});
