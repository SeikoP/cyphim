import { afterEach, describe, expect, it, vi } from "vitest";
import { getMovieDetailById, getMovieDetailByImdb, getMovieDetailByTmdb, getMovieImages, getMovieKeywords, getMoviePeople } from "./detail";

afterEach(() => vi.restoreAllMocks());

function detailResponse() {
  return new Response(JSON.stringify({
    movie: { slug: "exact-slug", name: "Exact movie", episodes: [] },
    episodes: [],
  }));
}

describe("PhimAPI exact movie lookup", () => {
  it.each([
    ["id", "movie-id", "/phim/id/movie-id", getMovieDetailById],
    ["tmdb", "tv/289219", "/tmdb/tv/289219", () => getMovieDetailByTmdb("tv", 289219)],
    ["imdb", "tt36594331", "/imdb/title/tt36594331", getMovieDetailByImdb],
  ])("uses the %s endpoint", async (_kind, _value, expectedPath, lookup) => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(detailResponse());

    const detail = await lookup(_value);

    expect(detail?.movie.slug).toBe("exact-slug");
    expect(new URL(String(fetchSpy.mock.calls[0][0])).pathname).toBe(expectedPath);
  });
});

describe("PhimAPI optional movie metadata", () => {
  it("requests people, keywords, and images from their auxiliary endpoints", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/peoples")) return new Response(JSON.stringify({ data: { profile_sizes: {}, peoples: [] } }));
      if (path.endsWith("/keywords")) return new Response(JSON.stringify({ data: { keywords: [] } }));
      return new Response(JSON.stringify({ data: { image_sizes: {}, images: [] } }));
    });

    await Promise.all([getMoviePeople("movie-slug"), getMovieKeywords("movie-slug"), getMovieImages("movie-slug")]);

    expect(fetchSpy.mock.calls.map(([input]) => new URL(String(input)).pathname)).toEqual(expect.arrayContaining([
      "/v1/api/phim/movie-slug/peoples", "/v1/api/phim/movie-slug/keywords", "/v1/api/phim/movie-slug/images",
    ]));
  });
});
