import { afterEach, describe, expect, it, vi } from "vitest";
import { getCatalogMovies, getCategoryMovies, getTaxonomyOptions } from "./phimapi/catalog";
import { getMovieDetail, getMovieImages, getMovieKeywords, getMoviePeople } from "./phimapi/detail";
import { searchMovies } from "./phimapi/search";

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as Response;
}

function listPayload(items: Array<Record<string, unknown>>) {
  return {
    status: "success",
    data: {
      APP_DOMAIN_CDN_IMAGE: "https://phimimg.com",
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

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("PhimAPI provider contract", () => {
  it("loads catalog movies only from PhimAPI and resolves relative poster URLs", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      expect(url.hostname).toBe("phimapi.com");
      expect(url.pathname).toBe("/v1/api/danh-sach/phim-bo");
      return jsonResponse(listPayload([
        {
          _id: "movie-id", slug: "phim-moi", name: "Phim mới", origin_name: "New Movie", type: "single",
          status: "completed", alternative_names: ["Alias"], trailer_url: "https://youtube.com/watch?v=1",
          view: 0, chieurap: false, poster_url: "uploads/movies/phim-moi.webp", year: 2026,
          tmdb: { id: 123, type: "movie", vote_average: 0, vote_count: 0 }, imdb: { id: "tt1", vote_average: 0, vote_count: 0 },
        },
      ]));
    }));

    const result = await getCatalogMovies("phim-bo", 1);

    expect(result.items?.[0]?.poster_url).toBe("https://phimimg.com/uploads/movies/phim-moi.webp");
    expect(result.items?.[0]).toMatchObject({ _id: "movie-id", type: "single", view: 0, chieurap: false, trailer_url: "https://youtube.com/watch?v=1" });
  });

  it("accepts auxiliary people, keyword, and image envelopes", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/peoples")) return jsonResponse({ status: "success", data: { profile_sizes: { w185: "https://img.test" }, peoples: [{ name: "Actor", profile_path: "/actor.jpg", character: "Hero" }] } });
      if (path.endsWith("/keywords")) return jsonResponse({ status: "success", data: { keywords: [{ name: "Action", name_vn: "Hành động" }] } });
      return jsonResponse({ status: "success", data: { image_sizes: { poster: { w500: "https://img.test" } }, images: [{ type: "poster", file_path: "/poster.jpg" }] } });
    }));

    await expect(getMoviePeople("phim-moi")).resolves.toMatchObject([{ name: "Actor", profileUrl: "https://img.test/actor.jpg" }]);
    await expect(getMovieKeywords("phim-moi")).resolves.toEqual([{ name: "Action", nameVn: "Hành động" }]);
    await expect(getMovieImages("phim-moi")).resolves.toMatchObject([{ type: "poster", url: "https://img.test/poster.jpg" }]);
  });

  it("loads category movies only from the matching PhimAPI endpoint", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      expect(url.hostname).toBe("phimapi.com");
      expect(url.pathname).toBe("/v1/api/the-loai/hanh-dong");
      return jsonResponse(listPayload([]));
    }));

    await getCategoryMovies("the-loai", "hanh-dong", 1);
  });

  it("loads movie detail without contacting another provider", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      expect(url.hostname).toBe("phimapi.com");
      expect(url.pathname).toBe("/phim/phim-moi");
      return jsonResponse({
        status: true,
        movie: { slug: "phim-moi", name: "Phim mới", poster_url: "https://phimimg.com/poster.webp" },
        episodes: [],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const detail = await getMovieDetail("phim-moi");

    expect(detail.movie.slug).toBe("phim-moi");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("loads search and taxonomy through PhimAPI endpoints only", async () => {
    const paths: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      expect(url.hostname).toBe("phimapi.com");
      paths.push(url.pathname);
      if (url.pathname === "/the-loai" || url.pathname === "/quoc-gia") {
        return jsonResponse({ status: "success", data: { items: [] } });
      }
      return jsonResponse(listPayload([]));
    }));

    await searchMovies("phim mới");
    await getTaxonomyOptions();

    expect(paths).toContain("/v1/api/tim-kiem");
    expect(paths).toContain("/the-loai");
    expect(paths).toContain("/quoc-gia");
  });
});
