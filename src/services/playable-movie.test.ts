import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveTmdbMovieHref } from "./playable-movie";

afterEach(() => vi.restoreAllMocks());

const movie = {
  id: 289219,
  media_type: "tv" as const,
  name: "Exact Title",
  original_name: "Exact Title",
};

describe("TMDB playable movie navigation", () => {
  it("opens the exact PhimAPI slug when the identifier resolves", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      movie: { slug: "exact-slug", name: "Exact Title", episodes: [] }, episodes: [],
    })));

    await expect(resolveTmdbMovieHref(movie)).resolves.toBe("/phim/exact-slug");
  });

  it("falls back to encoded title search when the exact lookup fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ status: false })));

    await expect(resolveTmdbMovieHref({ ...movie, name: "Title With Space" }))
      .resolves.toBe("/tim-kiem?keyword=Title%20With%20Space");
  });
});
