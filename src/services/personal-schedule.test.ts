import { describe, expect, it } from "vitest";
import { collectPersonalScheduleCandidates } from "./personal-schedule";

describe("collectPersonalScheduleCandidates", () => {
  it("uses stable TMDB identities from watched and favorite TV shows", () => {
    const candidates = collectPersonalScheduleCandidates(
      [
        {
          slug: "agent-kim",
          name: "Agent Kim",
          tmdb: { id: 296206, type: "tv" },
        },
        {
          slug: "movie-only",
          name: "Movie only",
          tmdb: { id: 99, type: "movie" },
        },
      ],
      [
        {
          movieSlug: "agent-kim-history",
          canonicalMovieKey: "tmdb:296206",
          movieName: "Agent Kim watched",
          posterUrl: "agent-kim.jpg",
          episodeName: "Tập 6",
          currentTime: 20,
          duration: 60,
          updatedAt: 2,
        },
        {
          movieSlug: "unknown",
          movieName: "Unknown",
          posterUrl: "unknown.jpg",
          episodeName: "Tập 1",
          currentTime: 20,
          duration: 60,
          updatedAt: 1,
        },
      ],
    );

    expect(candidates).toEqual([
      {
        id: 296206,
        movieSlug: "agent-kim-history",
        title: "Agent Kim watched",
        posterUrl: "agent-kim.jpg",
      },
    ]);
  });
});
