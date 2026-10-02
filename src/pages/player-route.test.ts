import { describe, expect, it } from "vitest";
import { createAndroidNavigationOrigin } from "../lib/android-navigation";
import { buildEpisodePlayerLink, buildResumePlayerLink, createEpisodePlayerSearchParams, createResumePlayerSearchParams } from "./player-route";

describe("player route helpers", () => {
  it("includes offline playback sources in resume params", () => {
    const params = createResumePlayerSearchParams({
      movieSlug: "phim-offline",
      movieName: "Phim Offline",
      posterUrl: "https://img.example/poster.jpg",
      episodeName: "Tập 2",
      episodeSlug: "tap-2",
      mediaUrl: "asset://offline.mp4",
      mpegtsUrl: "asset://offline.ts",
      currentTime: 120,
      resumeTime: 121,
      duration: 1000,
      updatedAt: 1000,
    });

    expect(params.get("mediaUrl")).toBe("asset://offline.mp4");
    expect(params.get("mpegtsUrl")).toBe("asset://offline.ts");
  });

  it("builds a resume link with poster override and existing stream params", () => {
    const href = buildResumePlayerLink(
      {
        movieSlug: "phim-online",
        movieName: "Phim Online",
        posterUrl: "",
        thumbUrl: "https://img.example/thumb.jpg",
        originName: "Online Movie",
        year: 2024,
        currentEpisode: "Tập 12",
        episodeCurrent: "12/24",
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        embedUrl: "https://embed.example/1",
        m3u8Url: "https://stream.example/1.m3u8",
        sourcePreference: "embed",
        currentTime: 90,
        resumeTime: 91,
        duration: 1000,
        updatedAt: 1000,
      },
      { posterUrl: "https://img.example/override.jpg" }
    );

    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("posterUrl")).toBe("https://img.example/override.jpg");
    expect(params.get("thumbUrl")).toBe("https://img.example/thumb.jpg");
    expect(params.get("originName")).toBe("Online Movie");
    expect(params.get("year")).toBe("2024");
    expect(params.get("currentEpisode")).toBe("Tập 12");
    expect(params.get("episodeCurrent")).toBe("12/24");
    expect(params.get("embedUrl")).toBe("https://embed.example/1");
    expect(params.get("m3u8Url")).toBe("https://stream.example/1.m3u8");
    expect(params.get("sourcePreference")).toBe("embed");
  });

  it("adds Android origin fallback metadata when provided", () => {
    const href = buildResumePlayerLink(
      {
        movieSlug: "phim-online",
        movieName: "Phim Online",
        posterUrl: "",
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        mediaUrl: "asset://offline.mp4",
        currentTime: 40,
        resumeTime: 41,
        duration: 1000,
        updatedAt: 1000,
      },
      {
        origin: createAndroidNavigationOrigin("home", "/"),
      }
    );

    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("originKind")).toBe("home");
    expect(params.get("originHref")).toBe("/");
  });

  it("marks normal resume links as explicit resume actions", () => {
    const params = createResumePlayerSearchParams({
      movieSlug: "phim-dang-xem",
      movieName: "Phim Đang Xem",
      posterUrl: "",
      episodeName: "Tập 6",
      episodeSlug: "tap-6",
      currentTime: 154,
      resumeTime: 154,
      duration: 2973,
      updatedAt: 1000,
    });

    expect(params.get("resumeAt")).toBe("154");
    expect(params.get("resumeMode")).toBe("force");
    expect(params.get("completed")).toBeNull();
  });

  it("marks completed resume links and starts replay from zero", () => {
    const params = createResumePlayerSearchParams({
      movieSlug: "phim-xong",
      movieName: "Phim Xong",
      posterUrl: "",
      episodeName: "Tập 5",
      episodeSlug: "tap-5",
      currentTime: 1190,
      resumeTime: 1190,
      duration: 1200,
      completedAt: Date.parse("2026-05-03T08:00:00.000Z"),
      updatedAt: 1000,
    });

    expect(params.get("completed")).toBe("1");
    expect(params.get("resumeAt")).toBe("0");
    expect(params.get("resumeMode")).toBeNull();
  });

  it("builds an explicit episode route without leaking resume from another episode", () => {
    const params = createEpisodePlayerSearchParams({
      movieSlug: "phim-series",
      movieName: "Phim Series",
      posterUrl: "https://img.example/poster.jpg",
      currentEpisode: "Tập 12",
      episodeCurrent: "12/24",
      serverName: "VIP",
      episode: {
        name: "Tập 2",
        slug: "tap-2",
        link_embed: "https://embed.example/2",
        link_m3u8: "https://stream.example/2.m3u8",
      },
    });

    expect(params.get("episodeName")).toBe("Tập 2");
    expect(params.get("embedUrl")).toBe("https://embed.example/2");
    expect(params.get("m3u8Url")).toBe("https://stream.example/2.m3u8");
    expect(params.get("resumeAt")).toBeNull();
    expect(params.get("resumeMode")).toBeNull();
    expect(params.get("completed")).toBeNull();
  });

  it("forces resume only for the watched episode being reopened", () => {
    const href = buildEpisodePlayerLink({
      movieSlug: "phim-series",
      movieName: "Phim Series",
      posterUrl: "https://img.example/poster.jpg",
      serverName: "VIP",
      episode: {
        name: "Tập 8",
        slug: "tap-8",
        link_m3u8: "https://stream.example/8.m3u8",
      },
      resumeAt: 245,
    });

    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("resumeAt")).toBe("245");
    expect(params.get("resumeMode")).toBe("force");
  });

  it("can build an episode route that explicitly prefers embed", () => {
    const params = createEpisodePlayerSearchParams({
      movieSlug: "phim-series",
      movieName: "Phim Series",
      posterUrl: "https://img.example/poster.jpg",
      serverName: "VIP",
      sourcePreference: "embed",
      episode: {
        name: "Tập 3",
        slug: "tap-3",
        link_embed: "https://embed.example/3",
        link_m3u8: "https://stream.example/3.m3u8",
      },
    });

    expect(params.get("sourcePreference")).toBe("embed");
  });
  it("preserves season-aware episode identity in player routes", () => {
    const params = createEpisodePlayerSearchParams({
      movieSlug: "series-season-2",
      canonicalMovieKey: "tmdb:999",
      seasonNumber: 2,
      episodeKey: "season-2:tap-1",
      movieName: "Series",
      posterUrl: "",
      serverName: "VIP",
      episode: {
        name: "Tập 1",
        slug: "tap-1",
        link_m3u8: "https://stream.example/s2e1.m3u8",
      },
    });

    expect(params.get("canonicalMovieKey")).toBe("tmdb:999");
    expect(params.get("seasonNumber")).toBe("2");
    expect(params.get("episodeKey")).toBe("season-2:tap-1");
  });
});
