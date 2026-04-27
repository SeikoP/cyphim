import { describe, expect, it } from "vitest";
import { applyEpisodeRouteTargetToSearchParams, buildResumePlayerLink, createResumePlayerSearchParams } from "./player-route";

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
        episodeName: "Tập 1",
        episodeSlug: "tap-1",
        embedUrl: "https://embed.example/1",
        m3u8Url: "https://stream.example/1.m3u8",
        currentTime: 90,
        resumeTime: 91,
        duration: 1000,
        updatedAt: 1000,
      },
      { posterUrl: "https://img.example/override.jpg" }
    );

    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("posterUrl")).toBe("https://img.example/override.jpg");
    expect(params.get("embedUrl")).toBe("https://embed.example/1");
    expect(params.get("m3u8Url")).toBe("https://stream.example/1.m3u8");
  });

  it("maps a native episode target back into player search params", () => {
    const params = applyEpisodeRouteTargetToSearchParams(
      new URLSearchParams({
        movieSlug: "phim-online",
        movieName: "Phim Online",
        posterUrl: "https://img.example/poster.jpg",
      }),
      {
        episodeName: "Tập 8",
        episodeSlug: "tap-8",
        serverName: "VIP",
        embedUrl: "https://embed.example/8",
        m3u8Url: "https://stream.example/8.m3u8",
      },
      { resumeAt: 0 }
    );

    expect(params.get("episodeName")).toBe("Tập 8");
    expect(params.get("episodeSlug")).toBe("tap-8");
    expect(params.get("serverName")).toBe("VIP");
    expect(params.get("embedUrl")).toBe("https://embed.example/8");
    expect(params.get("m3u8Url")).toBe("https://stream.example/8.m3u8");
    expect(params.get("resumeAt")).toBe("0");
  });
});
