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

  it("reuses the worker cache when another episode of the same show is watched", async () => {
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

    expect(requestTmdbSchedule).toHaveBeenCalledTimes(1);
  });

  it("fetches the schedule when a new unfinished show is added", async () => {
    const watched = (movieSlug: string, id: number) => ({
      movieSlug,
      canonicalMovieKey: `tmdb:${id}`,
      movieName: movieSlug,
      posterUrl: `${movieSlug}.jpg`,
      episodeName: "Tập 1",
      episodeKey: "s1e1",
      currentTime: 20,
      duration: 60,
      updatedAt: 1,
    });

    await getPersonalSchedule([], [watched("agent-kim", 296206)]);
    await getPersonalSchedule([], [watched("agent-kim", 296206), watched("new-show", 42)]);

    expect(requestTmdbSchedule).toHaveBeenCalledTimes(2);
  });

  it("ignores completed shows when building schedule candidates", () => {
    const candidates = collectPersonalScheduleCandidates([], [{
      movieSlug: "finished-show",
      canonicalMovieKey: "tmdb:42",
      movieName: "Finished show",
      posterUrl: "finished-show.jpg",
      episodeName: "Tập cuối",
      currentTime: 60,
      duration: 60,
      completedAt: 2,
      updatedAt: 2,
    }]);

    expect(candidates).toEqual([]);
  });
});
