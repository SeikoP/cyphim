import { afterEach, describe, expect, it, vi } from "vitest";
import { getCatalogMovies, getNewMovies } from "./phimapi/catalog";
import { getMovieDetail } from "./phimapi/detail";
import { searchMovies } from "./phimapi/search";

function createJsonResponse(payload: unknown): Response {
  return {
    ok: true,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response;
}

function createListPayload(items: Array<Record<string, unknown>>) {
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

function createPhimApiListPayload(items: Array<Record<string, unknown>>) {
  return {
    status: true,
    items,
    pagination: {
      totalItems: items.length,
      totalItemsPerPage: 24,
      currentPage: 1,
    },
  };
}

function createRejectedResponse(status = 503): Response {
  return {
    ok: false,
    status,
    statusText: "Service Unavailable",
    text: async () => JSON.stringify({ status: false }),
    json: async () => ({ status: false }),
  } as Response;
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
          return createJsonResponse(createListPayload([{
            slug: "tinh-yeu-khong-lien-quan",
            name: "Tình Yêu Không Liên Quan",
            origin_name: "Unrelated Love",
            thumb_url: "",
            poster_url: "",
            year: 2025,
          }]));
        }
        if (query === "Kung Fu Hustle") {
          return createJsonResponse(createListPayload([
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
          return createJsonResponse(createListPayload([{
            slug: "vua-hai-kich",
            name: "Vua Hài Kịch",
            origin_name: "King of Comedy",
            thumb_url: "",
            poster_url: "",
            year: 1999,
          }]));
        }
        return createJsonResponse(createListPayload([]));
      }
      if (url.pathname === "/phim/vua-hai-kich") {
        return createJsonResponse({
          movie: {
            slug: "vua-hai-kich",
            name: "Vua Hài Kịch",
            origin_name: "King of Comedy",
            thumb_url: "",
            poster_url: "",
            year: 1999,
            actor: ["Stephen Chow", "Cecilia Cheung"],
            director: ["Lee Lik-chi"],
          },
          episodes: [],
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
          return createJsonResponse(createListPayload([{
            slug: "tam-trang-khi-yeu",
            name: "Tâm Trạng Khi Yêu",
            origin_name: "In the Mood for Love",
            thumb_url: "",
            poster_url: "",
            year: 2000,
          }]));
        }
        return createJsonResponse(createListPayload([]));
      }
      return createJsonResponse({});
    });

    const results = await searchMovies("tony leung");

    expect(results[0]?.slug).toBe("tam-trang-khi-yeu");
    expect(results[0]?.searchMatchKind).toBe("actor");
    expect(results[0]?.searchMatchedPerson).toBe("tony leung");
    expect(results[0]?.actor).toContain("tony leung");
  });

  it("loads latest movies from PhimAPI", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "phimapi.com" && url.pathname === "/danh-sach/phim-moi-cap-nhat") {
        return createJsonResponse(createPhimApiListPayload([{
          slug: "doi-cai-thao",
          name: "Đời Cải Thảo",
          origin_name: "Cabbage Your Life",
          thumb_url: "https://img.example/thumb.jpg",
          poster_url: "https://img.example/poster.jpg",
          episode_current: "Tập 1",
          lang: "Vietsub",
          quality: "FHD",
          year: 2026,
        }]));
      }
      return createRejectedResponse(404);
    });

    const result = await getNewMovies(1);
    const [movie] = result.items ?? [];

    expect(movie?.slug).toBe("doi-cai-thao");
    expect(movie?.name).toBe("Đời Cải Thảo");
  });

  it("loads detail episodes with direct m3u8 links from PhimAPI", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "phimapi.com" && url.pathname === "/phim/doi-cai-thao") {
        return createJsonResponse({
          status: true,
          movie: {
            slug: "doi-cai-thao",
            name: "Đời Cải Thảo",
            origin_name: "Cabbage Your Life",
            thumb_url: "https://img.example/thumb.jpg",
            poster_url: "https://img.example/poster.jpg",
            year: 2026,
          },
          episodes: [{
            server_name: "Vietsub",
            server_data: [{
              name: "Tập 01",
              slug: "tap-01",
              link_embed: "https://player.phimapi.com/player/?url=https://cdn.example/index.m3u8",
              link_m3u8: "https://cdn.example/index.m3u8",
            }],
          }],
        });
      }
      return createRejectedResponse(404);
    });

    const result = await getMovieDetail("doi-cai-thao");
    const [server] = result.episodes;
    const [episode] = server?.items ?? [];

    expect(result.movie.slug).toBe("doi-cai-thao");
    expect(episode?.link_m3u8).toBe("https://cdn.example/index.m3u8");
  });

  it("loads search and catalog results from PhimAPI", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "phimapi.com" && url.pathname === "/v1/api/tim-kiem") {
        return createJsonResponse(createPhimApiListPayload([{
          slug: "doi-cai-thao",
          name: "Đời Cải Thảo",
          origin_name: "Cabbage Your Life",
          thumb_url: "",
          poster_url: "",
          year: 2026,
        }]));
      }
      if (url.hostname === "phimapi.com" && url.pathname === "/v1/api/danh-sach/phim-bo") {
        return createJsonResponse(createPhimApiListPayload([{
          slug: "phim-bo-phimapi",
          name: "Phim Bộ PhimAPI",
          origin_name: "PhimAPI Series",
          thumb_url: "",
          poster_url: "",
          year: 2026,
        }]));
      }
      return createRejectedResponse(404);
    });

    const [searchResult, catalogResult] = await Promise.all([
      searchMovies("doi cai thao"),
      getCatalogMovies("phim-bo", 1),
    ]);

    expect(searchResult[0]?.slug).toBe("doi-cai-thao");
    expect(catalogResult.items?.[0]?.slug).toBe("phim-bo-phimapi");
  });

  it("resolves relative PhimAPI catalog images against phimimg.com", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "phimapi.com" && url.pathname === "/v1/api/danh-sach/phim-bo") {
        return createJsonResponse(createPhimApiListPayload([{
          slug: "doi-cai-thao",
          name: "Đời Cải Thảo",
          origin_name: "Cabbage Your Life",
          thumb_url: "upload/vod/20260401-1/3da5e28a5385bce1bb889122860fad8d.jpg",
          poster_url: "upload/vod/20260401-1/2ce035e2b1c5494938e002300f9b939f.jpg",
          year: 2026,
        }]));
      }
      return createRejectedResponse(404);
    });

    const result = await getCatalogMovies("phim-bo", 1, { country: "han-quoc" });

    expect(result.items?.[0]?.slug).toBe("doi-cai-thao");
    expect(result.items?.[0]?.poster_url).toBe("https://phimimg.com/upload/vod/20260401-1/2ce035e2b1c5494938e002300f9b939f.jpg");
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining("phimapi.com/v1/api/danh-sach/phim-bo"), expect.anything());
  });
});
