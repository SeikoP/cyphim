import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectPersonalScheduleCandidates, getPersonalSchedule } from "./personal-schedule";
import { requestTmdbSchedule } from "./tmdb-client";

vi.mock("./tmdb-client", () => ({
  requestTmdbSchedule: vi.fn(),
}));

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
        scheduleRevision: "Tập 6",
      },
    ]);
  });
});

describe("getPersonalSchedule", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(requestTmdbSchedule).mockReset().mockResolvedValue({
      results: [{
        id: 296206,
        name: "Agent Kim",
        nextEpisode: { episodeNumber: 7, seasonNumber: 1, airDate: "2026-07-17" },
      }],
    });
  });

  it("refreshes the worker cache when the watched episode changes", async () => {
    const watched = {
      movieSlug: "agent-kim",
      canonicalMovieKey: "tmdb:296206",
      movieName: "Agent Kim",
      posterUrl: "agent-kim.jpg",
      episodeName: "Tập 1",
      episodeKey: "s1e1",
      currentTime: 20,
      duration: 60,
      updatedAt: 1,
    };

    await getPersonalSchedule([], [watched]);
    await getPersonalSchedule([], [{ ...watched, episodeName: "Tập 2", episodeKey: "s1e2" }]);

    expect(requestTmdbSchedule).toHaveBeenCalledTimes(2);
  });
});
