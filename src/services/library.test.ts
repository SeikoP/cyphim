import { describe, expect, it, beforeEach } from "vitest";
import { findContinueWatchingItem, getContinueWatching, mergeContinueWatching, upsertContinueWatching } from "./library";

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

  it("uu tien record moi nhat khi merge cloud va local", () => {
    const local = [
      {
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        episodeSlug: "tap-1",
        embedUrl: "https://embed.example/local",
        m3u8Url: "https://stream.example/local.m3u8",
        currentTime: 220,
        resumeTime: 221,
        duration: 1000,
        updatedAt: 1000,
      },
    ];

    const cloud = [
      {
        movieSlug: "phim-a",
        movieName: "Phim A",
        posterUrl: "",
        episodeName: "1",
        episodeSlug: "tap-1",
        embedUrl: "https://embed.example/cloud",
        m3u8Url: "https://stream.example/cloud.m3u8",
        currentTime: 180,
        resumeTime: 181,
        duration: 1000,
        updatedAt: 2000,
      },
    ];

    const merged = mergeContinueWatching(local, cloud);
    expect(merged).toHaveLength(1);
    expect(merged[0].updatedAt).toBe(2000);
    expect(merged[0].embedUrl).toBe("https://embed.example/cloud");
    expect(merged[0].resumeTime).toBe(221);
    expect(merged[0].currentTime).toBe(221);
    expect(merged[0].duration).toBe(1000);
  });

  it("tim duoc item resume theo episode slug", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-1",
      embedUrl: "https://embed.example/1",
      m3u8Url: "https://stream.example/1.m3u8",
      currentTime: 120,
      resumeTime: 121,
      duration: 1000,
      updatedAt: 1000
    });

    const item = findContinueWatchingItem("phim-a", "1", "tap-1");
    expect(item?.resumeTime).toBe(121);
    expect(item?.embedUrl).toBe("https://embed.example/1");
  });

  it("giu duoc source offline khi upsert va merge", () => {
    upsertContinueWatching({
      movieSlug: "phim-offline",
      movieName: "Phim Offline",
      posterUrl: "",
      episodeName: "2",
      episodeSlug: "tap-2",
      mediaUrl: "asset://offline.mp4",
      mpegtsUrl: "asset://offline.ts",
      currentTime: 180,
      resumeTime: 181,
      duration: 1000,
      updatedAt: 1000
    });

    upsertContinueWatching({
      movieSlug: "phim-offline",
      movieName: "Phim Offline",
      posterUrl: "",
      episodeName: "2",
      episodeSlug: "tap-2",
      currentTime: 240,
      resumeTime: 241,
      duration: 1000,
      updatedAt: 2000
    });

    const merged = mergeContinueWatching(getContinueWatching(), [
      {
        movieSlug: "phim-offline",
        movieName: "Phim Offline",
        posterUrl: "",
        episodeName: "2",
        episodeSlug: "tap-2",
        currentTime: 200,
        resumeTime: 201,
        duration: 1000,
        updatedAt: 1500,
      },
    ]);

    expect(merged[0].mediaUrl).toBe("asset://offline.mp4");
    expect(merged[0].mpegtsUrl).toBe("asset://offline.ts");
    expect(merged[0].resumeTime).toBe(241);
    expect(merged[0].currentTime).toBe(241);
  });

  it("khong de cloud item moi hon nhung ngheo du lieu reset currentTime va duration", () => {
    const merged = mergeContinueWatching(
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "1",
          episodeSlug: "tap-1",
          currentTime: 512,
          resumeTime: 513,
          duration: 1400,
          updatedAt: 1000,
        },
      ],
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "1",
          episodeSlug: "tap-1",
          currentTime: 0,
          resumeTime: 0,
          duration: 0,
          updatedAt: 2000,
        },
      ]
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].updatedAt).toBe(2000);
    expect(merged[0].currentTime).toBe(513);
    expect(merged[0].resumeTime).toBe(513);
    expect(merged[0].duration).toBe(1400);
  });

  it("giu lai episode slug khi cloud moi hon nhung thieu metadata", () => {
    const merged = mergeContinueWatching(
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "poster-local.jpg",
          episodeName: "1",
          episodeSlug: "tap-1",
          embedUrl: "https://embed.local/1",
          m3u8Url: "https://stream.local/1.m3u8",
          subtitleLangUsed: "vi",
          qualityWatched: "1080p",
          deviceName: "Desktop",
          currentTime: 420,
          resumeTime: 421,
          duration: 1600,
          updatedAt: 1000,
        },
      ],
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "1",
          currentTime: 421,
          resumeTime: 421,
          duration: 1600,
          updatedAt: 2000,
        },
      ]
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].updatedAt).toBe(2000);
    expect(merged[0].episodeSlug).toBe("tap-1");
    expect(merged[0].posterUrl).toBe("poster-local.jpg");
    expect(merged[0].embedUrl).toBe("https://embed.local/1");
    expect(merged[0].m3u8Url).toBe("https://stream.local/1.m3u8");
    expect(merged[0].subtitleLangUsed).toBe("vi");
    expect(merged[0].qualityWatched).toBe("1080p");
    expect(merged[0].deviceName).toBe("Desktop");
  });
});
