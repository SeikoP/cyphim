import { describe, expect, it, beforeEach } from "vitest";
import { getContinueWatching, upsertContinueWatching } from "./library";

describe("library continue watching", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("luu va sap xep lich su theo thoi gian cap nhat moi nhat", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-1",
      embedUrl: "https://embed.example/1",
      m3u8Url: "https://stream.example/1.m3u8",
      currentTime: 120,
      duration: 1000,
      updatedAt: 1000
    });

    upsertContinueWatching({
      movieSlug: "phim-b",
      movieName: "Phim B",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-1",
      embedUrl: "https://embed.example/2",
      m3u8Url: "https://stream.example/2.m3u8",
      currentTime: 180,
      duration: 1200,
      updatedAt: 2000
    });

    const items = getContinueWatching();
    expect(items).toHaveLength(2);
    expect(items[0].movieSlug).toBe("phim-b");
    expect(items[1].movieSlug).toBe("phim-a");
  });
});
