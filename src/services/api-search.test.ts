import { afterEach, describe, expect, it, vi } from "vitest";
import { getCatalogMovies, getMovieDetail, getNewMovies, searchMovies } from "./api";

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
          if (url.hostname === "phimapi.com") {
            return createJsonResponse(createOphimPayload([]));
          }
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

  it("uses PhimAPI for latest movies when OPhim is unavailable", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "ophim1.com") return createRejectedResponse();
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

  it("uses PhimAPI detail episodes with direct m3u8 links when OPhim is unavailable", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "ophim1.com") return createRejectedResponse();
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

  it("uses PhimAPI search and catalog fallback when OPhim is unavailable", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "ophim1.com") return createRejectedResponse();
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

  it("prefers OPhim catalog results so OPhim handles catalog images", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "ophim1.com" && url.pathname === "/v1/api/danh-sach/phim-bo") {
        return createJsonResponse(createOphimPayload([{
          slug: "chu-tich-tap-su",
          name: "Chủ Tịch Tập Sự",
          origin_name: "Intern Chairman",
          thumb_url: "chu-tich-tap-su-thumb.jpg",
          poster_url: "chu-tich-tap-su-poster.jpg",
          year: 2026,
        }]));
      }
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

    expect(result.items?.[0]?.slug).toBe("chu-tich-tap-su");
    expect(result.items?.[0]?.poster_url).toBe("https://img.ophim.live/uploads/movies/chu-tich-tap-su-poster.jpg");
    expect(fetchSpy).not.toHaveBeenCalledWith(expect.stringContaining("phimapi.com/v1/api/danh-sach/phim-bo"), expect.anything());
  });

  it("merges PhimAPI and OPhim detail when the same movie has different source slugs and newer episodes", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "phimapi.com" && url.pathname === "/phim/ophim-thien-huong") {
        return createRejectedResponse(404);
      }
      if (url.hostname === "ophim1.com" && url.pathname === "/v1/api/phim/ophim-thien-huong") {
        return createJsonResponse({
          data: {
            item: {
              slug: "ophim-thien-huong",
              name: "Thiên Hương",
              origin_name: "The Eternal Fragrance",
              year: 2026,
              tmdb: { id: 1234, type: "tv" },
              episodes: [{
                server_name: "Vietsub",
                server_data: [
                  { name: "Tập 1", slug: "tap-1", link_m3u8: "https://ophim.example/e1.m3u8" },
                  { name: "Tập 10", slug: "tap-10", link_m3u8: "https://ophim.example/e10.m3u8" },
                ],
              }],
            },
          },
        });
      }
      if (url.hostname === "phimapi.com" && url.pathname === "/v1/api/tim-kiem") {
        return createJsonResponse(createPhimApiListPayload([{
          slug: "phimapi-thien-huong",
          name: "Thiên Hương",
          origin_name: "The Eternal Fragrance",
          year: 2026,
          tmdb: { id: 1234, type: "tv" },
        }]));
      }
      if (url.hostname === "phimapi.com" && url.pathname === "/phim/phimapi-thien-huong") {
        return createJsonResponse({
          status: true,
          movie: {
            slug: "phimapi-thien-huong",
            name: "Thiên Hương",
            origin_name: "The Eternal Fragrance",
            year: 2026,
            tmdb: { id: 1234, type: "tv" },
          },
          episodes: [{
            server_name: "Vietsub",
            server_data: [
              { name: "1", slug: "tap-1", link_m3u8: "https://phimapi.example/e1.m3u8" },
              { name: "12", slug: "tap-12", link_m3u8: "https://phimapi.example/e12.m3u8" },
            ],
          }],
        });
      }
      return createRejectedResponse(404);
    });

    const result = await getMovieDetail("ophim-thien-huong");
    const [autoServer] = result.episodes;

    expect(result.movie.slug).toBe("ophim-thien-huong");
    expect(result.movie.sourceRefs?.ophim?.slug).toBe("ophim-thien-huong");
    expect(result.movie.sourceRefs?.phimapi?.slug).toBe("phimapi-thien-huong");
    expect(result.episodes.map((server) => server.server_name)).toEqual([
      "Tự động · Ưu tiên nguồn tốt nhất",
      "PhimAPI · Vietsub",
      "OPhim · Vietsub",
    ]);
    expect(autoServer?.items?.map((episode) => episode.episodeKey)).toEqual(["tap-1", "tap-10", "tap-12"]);
    expect(autoServer?.items?.find((episode) => episode.episodeKey === "tap-12")?.source).toBe("phimapi");
  });

  it("does not merge a source candidate with matching title but conflicting year", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.hostname === "phimapi.com" && url.pathname === "/phim/ophim-remake") {
        return createRejectedResponse(404);
      }
      if (url.hostname === "ophim1.com" && url.pathname === "/v1/api/phim/ophim-remake") {
        return createJsonResponse({
          data: {
            item: {
              slug: "ophim-remake",
              name: "Bản Tình Ca",
              origin_name: "Love Song",
              year: 2026,
              episodes: [{
                server_name: "Vietsub",
                server_data: [
                  { name: "Tập 1", slug: "tap-1", link_m3u8: "https://ophim.example/e1.m3u8" },
                ],
              }],
            },
          },
        });
      }
      if (url.hostname === "phimapi.com" && url.pathname === "/v1/api/tim-kiem") {
        return createJsonResponse(createPhimApiListPayload([{
          slug: "phimapi-old-love-song",
          name: "Bản Tình Ca",
          origin_name: "Love Song",
          year: 2019,
        }]));
      }
      if (url.hostname === "phimapi.com" && url.pathname === "/phim/phimapi-old-love-song") {
        return createJsonResponse({
          status: true,
          movie: {
            slug: "phimapi-old-love-song",
            name: "Bản Tình Ca",
            origin_name: "Love Song",
            year: 2019,
          },
          episodes: [{
            server_name: "Vietsub",
            server_data: [
              { name: "1", slug: "tap-1", link_m3u8: "https://phimapi.example/old-e1.m3u8" },
            ],
          }],
        });
      }
      return createRejectedResponse(404);
    });

    const result = await getMovieDetail("ophim-remake");

    expect(result.movie.sourceRefs?.ophim?.slug).toBe("ophim-remake");
    expect(result.movie.sourceRefs?.phimapi).toBeUndefined();
    expect(result.episodes.map((server) => server.server_name)).toEqual(["OPhim · Vietsub"]);
  });
});
