import { afterEach, describe, expect, it, vi } from "vitest";
import { getCatalogMovies, getCategoryMovies, getTaxonomyOptions } from "./phimapi/catalog";
import { getMovieDetail } from "./phimapi/detail";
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
        { slug: "phim-moi", name: "Phim mới", poster_url: "uploads/movies/phim-moi.webp" },
      ]));
    }));

    const result = await getCatalogMovies("phim-bo", 1);

    expect(result.items?.[0]?.poster_url).toBe("https://phimimg.com/uploads/movies/phim-moi.webp");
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
