import { describe, expect, it } from "vitest";
import type { PlayerServer } from "../../domain/media/playback-sources";
import type { ContinueWatchingItem } from "../../services/library";
import { getMovieHistory, resolveWatchTarget } from "./watch-target";

const episode = (number: number) => ({ name: `Tập ${number}`, slug: `tap-${number}`, link_m3u8: `https://cdn.test/${number}.m3u8`, link_embed: "" });
const server = (count: number, name = "Vietsub") => ({ name, items: Array.from({ length: count }, (_, index) => episode(index + 1)) }) as PlayerServer;
const watched = (number: number, currentTime: number, updatedAt = number): ContinueWatchingItem => ({
  movieSlug: "phim-a", movieName: "Phim A", posterUrl: "", episodeName: `Tập ${number}`, episodeSlug: `tap-${number}`, currentTime, duration: 1200, updatedAt,
});

describe("resolveWatchTarget", () => {
  it("starts at the first episode when nothing was watched", () => {
    expect(resolveWatchTarget([server(3)], [])).toMatchObject({ label: "Xem Tập 1", resumeAt: 0 });
    expect(resolveWatchTarget([server(1)], [])?.label).toBe("Xem phim");
  });

  it("resumes the latest unfinished episode at its saved position", () => {
    const history = getMovieHistory([watched(1, 1200), watched(2, 300), { ...watched(3, 90, 99), movieSlug: "phim-khac" }], "phim-a");
    expect(resolveWatchTarget([server(3)], history)).toMatchObject({ label: "Xem tiếp Tập 2", resumeAt: 300, episode: { slug: "tap-2" } });
  });

  it("moves on to the next episode after finishing one, from the beginning", () => {
    expect(resolveWatchTarget([server(3)], [watched(2, 1200)])).toMatchObject({ label: "Xem Tập 3", resumeAt: 0 });
  });

  it("offers a rewatch when the last available episode is finished", () => {
    expect(resolveWatchTarget([server(3)], [watched(3, 1200)])).toMatchObject({ label: "Xem lại Tập 3", resumeAt: 0 });
  });

  it("finds the episode on another server when the preferred one lacks it", () => {
    expect(resolveWatchTarget([server(1, "A"), server(3, "B")], [watched(2, 60)])).toMatchObject({ serverName: "B", label: "Xem tiếp Tập 2" });
  });

  it("returns nothing without a playable source", () => {
    expect(resolveWatchTarget([], [watched(1, 60)])).toBeNull();
  });
});
