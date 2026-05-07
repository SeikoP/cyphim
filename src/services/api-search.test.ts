import { afterEach, describe, expect, it, vi } from "vitest";
import { searchMovies } from "./api";

function createJsonResponse(payload: unknown): Response {
  return {
    ok: true,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response;
}

function createOphimPayload(items: Array<Record<string, unknown>>) {
  return {
    data: {
      items,
      params: {
        pagination: {
          totalItems: items.length,
          totalItemsPerPage: 24,
          currentPage: 1,
        },
      },
    },
  };
}

describe("movie search", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("uses TMDB person credits so actor names search related movies, not only title keywords", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return createJsonResponse({
          results: [{
            id: 57607,
            name: "Stephen Chow",
            known_for_department: "Acting",
            popularity: 30,
            known_for: [{
              id: 9470,
              title: "Kung Fu Hustle",
              original_title: "Kung Fu Hustle",
              poster_path: null,
              backdrop_path: null,
              overview: "",
              vote_average: 7.4,
              vote_count: 1_000,
              media_type: "movie",
              popularity: 90,
            }],
          }],
        });
      }
      if (url.pathname === "/3/person/57607/combined_credits") {
        return createJsonResponse({
          cast: [{
            id: 9470,
            title: "Kung Fu Hustle",
            original_title: "Kung Fu Hustle",
            poster_path: null,
            backdrop_path: null,
            overview: "",
            vote_average: 7.4,
            vote_count: 1_000,
            media_type: "movie",
            popularity: 90,
          }],
        });
      }
      if (url.pathname === "/3/person/57607") {
        return createJsonResponse({
          also_known_as: ["Stephen Chow Sing-Chi"],
        });
      }
      if (url.pathname.includes("/v1/api/tim-kiem")) {
        const query = url.searchParams.get("keyword") || "";
        if (query === "châu tinh trì") {
          return createJsonResponse(createOphimPayload([{
            slug: "tinh-yeu-khong-lien-quan",
            name: "Tình Yêu Không Liên Quan",
            origin_name: "Unrelated Love",
            thumb_url: "",
            poster_url: "",
            year: 2025,
          }]));
        }
        if (query === "Kung Fu Hustle") {
          return createJsonResponse(createOphimPayload([
            {
              slug: "tinh-yeu-nham-credit",
              name: "Tình Yêu Nhầm Credit",
              origin_name: "Wrong Credit",
              thumb_url: "",
              poster_url: "",
              year: 2024,
            },
            {
              slug: "tuyet-dinh-kungfu",
              name: "Tuyệt Đỉnh Kungfu",
              origin_name: "Kung Fu Hustle",
              thumb_url: "",
              poster_url: "",
              year: 2004,
            },
          ]));
        }
        if (query === "Stephen Chow") {
          return createJsonResponse(createOphimPayload([{
            slug: "vua-hai-kich",
            name: "Vua Hài Kịch",
            origin_name: "King of Comedy",
            thumb_url: "",
            poster_url: "",
            year: 1999,
          }]));
        }
        return createJsonResponse(createOphimPayload([]));
      }
      if (url.pathname === "/v1/api/phim/vua-hai-kich") {
        return createJsonResponse({
          data: {
            item: {
              slug: "vua-hai-kich",
              name: "Vua Hài Kịch",
              origin_name: "King of Comedy",
              thumb_url: "",
              poster_url: "",
              year: 1999,
              actor: ["Stephen Chow", "Cecilia Cheung"],
              director: ["Lee Lik-chi"],
              episodes: [],
            },
          },
        });
      }
      return createJsonResponse({});
    });

    const results = await searchMovies("châu tinh trì");

    expect(results.map((movie) => movie.slug)).toContain("tuyet-dinh-kungfu");
    expect(results.map((movie) => movie.slug)).toContain("vua-hai-kich");
    expect(results.map((movie) => movie.slug)).not.toContain("tinh-yeu-khong-lien-quan");
    expect(results.map((movie) => movie.slug)).not.toContain("tinh-yeu-nham-credit");
    expect(results[0]?.searchMatchKind).toBe("actor");
    expect(results[0]?.searchMatchedPerson).toBe("châu tinh trì");
    expect(results[0]?.actor).toContain("châu tinh trì");
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining("/3/search/person"), expect.any(Object));
  });

  it("uses the same person-credit flow for other actor names without a fixed name map", async () => {
    vi.stubEnv("VITE_TMDB_TOKEN", "token");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/3/search/person") {
        return createJsonResponse({
          results: [{
            id: 1337,
            name: "Tony Leung Chiu-wai",
            known_for_department: "Acting",
            popularity: 20,
            known_for: [{
              id: 843,
              title: "In the Mood for Love",
              original_title: "In the Mood for Love",
              poster_path: null,
              backdrop_path: null,
              overview: "",
              vote_average: 8.1,
              vote_count: 1_000,
              media_type: "movie",
              popularity: 70,
            }],
          }],
        });
      }
      if (url.pathname === "/3/person/1337/combined_credits") {
        return createJsonResponse({ cast: [] });
      }
      if (url.pathname.includes("/v1/api/tim-kiem")) {
        const query = url.searchParams.get("keyword") || "";
        if (query === "In the Mood for Love") {
          return createJsonResponse(createOphimPayload([{
            slug: "tam-trang-khi-yeu",
            name: "Tâm Trạng Khi Yêu",
            origin_name: "In the Mood for Love",
            thumb_url: "",
            poster_url: "",
            year: 2000,
          }]));
        }
        return createJsonResponse(createOphimPayload([]));
      }
      return createJsonResponse({});
    });

    const results = await searchMovies("tony leung");

    expect(results[0]?.slug).toBe("tam-trang-khi-yeu");
    expect(results[0]?.searchMatchKind).toBe("actor");
    expect(results[0]?.searchMatchedPerson).toBe("tony leung");
    expect(results[0]?.actor).toContain("tony leung");
  });
});
