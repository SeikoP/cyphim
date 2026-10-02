import { describe, expect, it } from "vitest";
import { getSeriesDisplayTitle, groupMoviesBySeries } from "./series-grouping";
import type { Movie } from "../types/movie";

describe("series grouping", () => {
  it("groups TV seasons by TMDB id while keeping movies and seasons distinct", () => {
    const movies: Movie[] = [
      { slug: "show-season-2", name: "Show Mùa 2", tmdb: { id: 42, type: "tv", season: 2 } },
      { slug: "movie", name: "Movie", tmdb: { id: 7, type: "movie" } },
      { slug: "show-season-1", name: "Show Mùa 1", tmdb: { id: 42, type: "tv", season: 1 } },
    ];

    const groups = groupMoviesBySeries(movies);

    expect(groups).toHaveLength(2);
    expect(groups[0].key).toBe("series:tmdb:42");
    expect(groups[0].primary.slug).toBe("show-season-2");
    expect(groups[0].seasons.map((movie) => movie.tmdb?.season)).toEqual([1, 2]);
    expect(groups[0].seasonCount).toBe(2);
    expect(getSeriesDisplayTitle(groups[0])).toBe("Show");
    expect(groups[1].primary.slug).toBe("movie");
  });

  it("deduplicates duplicate provider records for the same season", () => {
    const groups = groupMoviesBySeries([
      { slug: "show-season-1-a", name: "Show Season 1", tmdb: { id: 42, type: "tv", season: 1 } },
      { slug: "show-season-1-b", name: "Show Season 1", tmdb: { id: 42, type: "tv", season: 1 } },
    ]);

    expect(groups[0].seasons).toHaveLength(1);
    expect(groups[0].seasonCount).toBe(1);
  });
});
