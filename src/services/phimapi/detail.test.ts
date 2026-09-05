import { afterEach, describe, expect, it, vi } from "vitest";
import { getMovieDetailById, getMovieDetailByImdb, getMovieDetailByTmdb } from "./detail";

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
