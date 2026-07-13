import { describe, expect, it } from "vitest";
import { mergeMovieSourceDetails, normalizeEpisodeKey } from "./movie-source-merge";
import type { MovieDetail } from "../types/movie";

describe("movie source merge", () => {
  it("keeps decimal, extra, and special episodes as distinct keys", () => {
    expect(normalizeEpisodeKey("Tap 12.5", "tap-12-5")).toBe("tap-12-5");
    expect(normalizeEpisodeKey("Tap 12 Extra", "tap-12-extra")).toBe("tap-12-extra");
    expect(normalizeEpisodeKey("OVA", "ova")).toBe("ova");
    expect(normalizeEpisodeKey("Special", "special")).toBe("special");
    expect(normalizeEpisodeKey("Trailer", "trailer")).toBe("trailer");
  });

  it("does not collapse numbered episodes into special episodes", () => {
    const detail: MovieDetail = {
      movie: { slug: "phim-a", name: "Phim A", source: "phimapi" },
      episodes: [{
        server_name: "PhimAPI · Vietsub",
        source: "phimapi",
        items: [
          { name: "Tap 12", slug: "tap-12", source: "phimapi", link_m3u8: "https://stream.example/e12.m3u8" },
          { name: "Tap 12 Extra", slug: "tap-12-extra", source: "phimapi", link_m3u8: "https://stream.example/e12-extra.m3u8" },
          { name: "OVA", slug: "ova", source: "phimapi", link_m3u8: "https://stream.example/ova.m3u8" },
        ],
      }],
    };

    const autoServer = mergeMovieSourceDetails([detail]).episodes[0];

    expect(autoServer?.items?.map((episode) => episode.episodeKey)).toEqual([
      "tap-12",
      "tap-12-extra",
      "ova",
    ]);
  });
});
