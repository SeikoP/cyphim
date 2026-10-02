import { describe, expect, it, beforeEach, vi } from "vitest";
import { safeLocalStorageGet } from "../runtime/storage/local-store";
import { getScopedStorageKey, setActiveStorageUserId } from "../runtime/storage/user-scope";
import { setRuntimeStatus, type AppRuntimeStatus } from "../runtime/status/runtime-status";
import {
  CONTINUE_STORAGE_KEY,
  LIBRARY_UPDATED_EVENT,
  findContinueWatchingItem,
  getContinueWatching,
  getLatestContinueWatchingByMovie,
  mergeContinueWatching,
  setContinueWatching,
  upsertContinueWatching,
} from "./library";

function setRuntimeCloudEnabled(cloudEnabled: boolean): void {
  setRuntimeStatus({
    config: {
      mode: "web",
      device: "web",
      uiProfile: "default",
      requiredEnvKeys: [],
      missingEnvKeys: [],
      cloudEnabled,
      tmdbEnabled: false,
      offlineDownloadProvider: "unavailable",
      deferredServices: false,
      reducedMotionAndroid: false,
    },
    capabilities: {
      tauri: false,
      notifications: false,
      offlineDownload: false,
      offlineLocalPipeline: false,
      offlineAndroidNative: false,
      directHls: true,
      nativeHls: false,
      localStorage: true,
      compactUi: false,
      deferredServices: false,
      reducedMotion: false,
    },
    issues: [],
    warningMessage: null,
    initializedAt: Date.now(),
  } satisfies AppRuntimeStatus);
}

describe("library continue watching", () => {
  beforeEach(() => {
    localStorage.clear();
    setRuntimeCloudEnabled(false);
    setActiveStorageUserId(null);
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

  it("tra ve tap moi nhat cho moi phim trong danh sach xem tiep", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      currentTime: 120,
      duration: 1000,
      updatedAt: 1000,
    });

    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 4",
      episodeSlug: "tap-4",
      currentTime: 80,
      duration: 1000,
      updatedAt: 4000,
    });

    upsertContinueWatching({
      movieSlug: "phim-b",
      movieName: "Phim B",
      posterUrl: "",
      episodeName: "Tập 2",
      episodeSlug: "tap-2",
      currentTime: 90,
      duration: 1000,
      updatedAt: 3000,
    });

    const items = getLatestContinueWatchingByMovie();

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ movieSlug: "phim-a", episodeName: "Tập 4" });
    expect(items[1]).toMatchObject({ movieSlug: "phim-b", episodeName: "Tập 2" });
  });

  it("khong de tap cu noi lai khi tap moi hon da gan ket thuc", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 300,
      duration: 1200,
      updatedAt: 1000,
    });

    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 5",
      episodeSlug: "tap-5",
      currentTime: 1190,
      resumeTime: 1190,
      duration: 1200,
      updatedAt: 5000,
    });

    expect(getContinueWatching()).toEqual([]);
    expect(getLatestContinueWatchingByMovie()).toEqual([]);
  });

  it("giu tap da hoan thanh trong lich su local khi final checkpoint duoc forceKeep", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 5",
      episodeSlug: "tap-5",
      currentTime: 1200,
      resumeTime: 1200,
      duration: 1200,
      updatedAt: 5000,
    }, { forceKeep: true });

    expect(getContinueWatching()).toEqual([
      expect.objectContaining({
        movieSlug: "phim-a",
        episodeName: "Tập 5",
        currentTime: 1200,
        resumeTime: 1200,
        duration: 1200,
      }),
    ]);
  });

  it("an phim khoi xem tiep khi cloud co tap moi hon da gan ket thuc", () => {
    const merged = mergeContinueWatching(
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "Tập 3",
          episodeSlug: "tap-3",
          currentTime: 300,
          duration: 1200,
          updatedAt: 1000,
        },
      ],
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "Tập 5",
          episodeSlug: "tap-5",
          currentTime: 1190,
          resumeTime: 1190,
          duration: 1200,
          updatedAt: 5000,
        },
      ]
    );

    setContinueWatching(merged);

    expect(getContinueWatching()).toHaveLength(2);
    expect(getLatestContinueWatchingByMovie()).toEqual([]);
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

  it("cho phep replay session moi reset progress va xoa completedAt cu", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-1",
      currentTime: 1200,
      resumeTime: 1200,
      duration: 1200,
      sessionId: "desktop-session",
      progressVersion: 12,
      completedAt: 5000,
      updatedAt: 5000,
    }, { forceKeep: true });

    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-1",
      currentTime: 240,
      resumeTime: 240,
      duration: 1200,
      sessionId: "android-session",
      progressVersion: 1,
      updatedAt: 6000,
    }, { allowProgressReset: true });

    const item = findContinueWatchingItem("phim-a", "1", "tap-1");
    expect(item).toEqual(
      expect.objectContaining({
        currentTime: 240,
        resumeTime: 240,
        sessionId: "android-session",
        progressVersion: 1,
      }),
    );
    expect(item).not.toHaveProperty("completedAt");
  });

  it("van giu monotonic checkpoint trong cung mot session", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-1",
      currentTime: 780,
      resumeTime: 780,
      duration: 1800,
      sessionId: "android-session",
      progressVersion: 2,
      updatedAt: 1000,
    });

    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-1",
      currentTime: 240,
      resumeTime: 240,
      duration: 1800,
      sessionId: "android-session",
      progressVersion: 3,
      updatedAt: 2000,
    }, { allowProgressReset: true });

    expect(findContinueWatchingItem("phim-a", "1", "tap-1")).toEqual(
      expect.objectContaining({
        currentTime: 780,
        resumeTime: 780,
        progressVersion: 3,
      }),
    );
  });

  it("khong nhan replay progress thap hon khi merge neu khong co reset op explicit", () => {
    const merged = mergeContinueWatching(
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "1",
          episodeSlug: "tap-1",
          currentTime: 780,
          resumeTime: 780,
          duration: 1800,
          sessionId: "desktop-session",
          progressVersion: 8,
          completedAt: 4000,
          updatedAt: 1000,
          lastCheckpointAt: 1000,
        },
      ],
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "1",
          episodeSlug: "tap-1",
          currentTime: 240,
          resumeTime: 240,
          duration: 1800,
          sessionId: "android-session",
          progressVersion: 1,
          updatedAt: 2000,
          lastCheckpointAt: 2000,
        },
      ],
    );

    expect(merged).toEqual([
      expect.objectContaining({
        currentTime: 780,
        resumeTime: 780,
        sessionId: "android-session",
        progressVersion: 8,
        completedAt: 4000,
      }),
    ]);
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

  it("ghi cache xem tiep vao scoped localStorage khi dang nhap va cloud duoc bat", () => {
    setRuntimeCloudEnabled(true);
    setActiveStorageUserId("user-1");

    upsertContinueWatching({
      movieSlug: "phim-cloud",
      movieName: "Phim Cloud",
      posterUrl: "",
      episodeName: "Tập 3",
      episodeSlug: "tap-3",
      currentTime: 120,
      duration: 1000,
      updatedAt: 3000,
    });

    expect(getContinueWatching()).toEqual([
      expect.objectContaining({
        movieSlug: "phim-cloud",
        episodeName: "Tập 3",
        episodeKey: "tap-3",
      }),
    ]);
    expect(safeLocalStorageGet(getScopedStorageKey(CONTINUE_STORAGE_KEY), null)).toEqual([
      expect.objectContaining({
        movieSlug: "phim-cloud",
        episodeName: "Tập 3",
        episodeKey: "tap-3",
      }),
    ]);
  });

  it("dung episodeKey explicit de tach record khi payload thieu episodeSlug", () => {
    const merged = mergeContinueWatching(
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "Tập đặc biệt",
          episodeKey: "server-a-special",
          currentTime: 120,
          resumeTime: 120,
          duration: 1000,
          updatedAt: 1000,
        },
      ],
      [
        {
          movieSlug: "phim-a",
          movieName: "Phim A",
          posterUrl: "",
          episodeName: "Tập đặc biệt",
          episodeKey: "server-b-special",
          currentTime: 300,
          resumeTime: 300,
          duration: 1000,
          updatedAt: 2000,
        },
      ],
    );

    expect(merged.map((item) => item.episodeKey).sort()).toEqual(["server-a-special", "server-b-special"]);
  });

  it("gom progress cung tap khi doi provider co episodeSlug khac nhung episodeKey giong nhau", () => {
    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      episodeKey: "tap-1",
      m3u8Url: "https://phimapi.example/e1.m3u8",
      currentTime: 120,
      resumeTime: 120,
      duration: 1000,
      updatedAt: 1000,
    });

    upsertContinueWatching({
      movieSlug: "phim-a",
      movieName: "Phim A",
      posterUrl: "",
      episodeName: "1",
      episodeSlug: "tap-01",
      episodeKey: "tap-1",
      m3u8Url: "https://media.example/e1.m3u8",
      currentTime: 220,
      resumeTime: 220,
      duration: 1000,
      updatedAt: 2000,
    });

    const items = getContinueWatching();

    expect(items).toHaveLength(1);
    expect(items[0]).toEqual(expect.objectContaining({
      episodeKey: "tap-1",
      episodeSlug: "tap-01",
      m3u8Url: "https://media.example/e1.m3u8",
      resumeTime: 220,
    }));
    expect(findContinueWatchingItem("phim-a", "Tập 1", "tap-1")?.resumeTime).toBe(220);
    expect(findContinueWatchingItem("phim-a", "1", "tap-01")?.resumeTime).toBe(220);
  });

  it("gom progress cung phim khi doi provider co movieSlug khac nhung canonicalMovieKey giong nhau", () => {
    const merged = mergeContinueWatching(
      [
        {
          movieSlug: "phimapi-thien-huong",
          canonicalMovieKey: "tmdb:1234",
          movieName: "Thiên Hương",
          posterUrl: "",
          episodeName: "Tập 1",
          episodeSlug: "tap-1",
          episodeKey: "tap-1",
          currentTime: 120,
          resumeTime: 120,
          duration: 1000,
          updatedAt: 1000,
        },
      ],
      [
        {
          movieSlug: "phimapi-thien-huong",
          canonicalMovieKey: "tmdb:1234",
          movieName: "Thiên Hương",
          posterUrl: "",
          episodeName: "1",
          episodeSlug: "tap-01",
          episodeKey: "tap-1",
          currentTime: 240,
          resumeTime: 240,
          duration: 1000,
          updatedAt: 2000,
        },
      ]
    );

    expect(merged).toHaveLength(1);
    expect(merged[0]).toEqual(expect.objectContaining({
      movieSlug: "phimapi-thien-huong",
      canonicalMovieKey: "tmdb:1234",
      episodeKey: "tap-1",
      resumeTime: 240,
    }));
  });

  it("tach biet cache lich su theo user scope khi dang nhap", () => {
    setRuntimeCloudEnabled(true);
    setActiveStorageUserId("user-1");

    setContinueWatching([
      {
        movieSlug: "phim-cloud",
        movieName: "Phim Cloud",
        posterUrl: "",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 120,
        duration: 1000,
        updatedAt: 3000,
      },
    ]);

    expect(getContinueWatching()).toHaveLength(1);
    expect(safeLocalStorageGet(getScopedStorageKey(CONTINUE_STORAGE_KEY), null)).toHaveLength(1);

    setActiveStorageUserId("user-2");

    expect(getContinueWatching()).toEqual([]);
    expect(safeLocalStorageGet(getScopedStorageKey(CONTINUE_STORAGE_KEY), null)).toBeNull();

    setActiveStorageUserId("user-1");

    expect(getContinueWatching()).toEqual([
      expect.objectContaining({
        movieSlug: "phim-cloud",
        episodeName: "Tập 3",
      }),
    ]);
  });

  it("khong phat event cap nhat neu watch-history realtime hydrate khong doi du lieu", () => {
    const listener = vi.fn();
    window.addEventListener(LIBRARY_UPDATED_EVENT, listener);
    const items = [
      {
        movieSlug: "phim-cloud",
        movieName: "Phim Cloud",
        posterUrl: "",
        episodeName: "Tập 3",
        episodeSlug: "tap-3",
        currentTime: 120,
        resumeTime: 120,
        duration: 1000,
        updatedAt: 3000,
      },
    ];

    setContinueWatching(items);
    listener.mockClear();
    setContinueWatching([...items]);

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener(LIBRARY_UPDATED_EVENT, listener);
  });
  it("keeps identical episode numbers separate across seasons", () => {
    upsertContinueWatching({
      movieSlug: "show-season-1",
      canonicalMovieKey: "tmdb:900",
      seasonNumber: 1,
      movieName: "Show",
      posterUrl: "",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      episodeKey: "season-1:tap-1",
      currentTime: 120,
      resumeTime: 120,
      duration: 1200,
      updatedAt: 1000,
    });

    upsertContinueWatching({
      movieSlug: "show-season-2",
      canonicalMovieKey: "tmdb:900",
      seasonNumber: 2,
      movieName: "Show",
      posterUrl: "",
      episodeName: "Tập 1",
      episodeSlug: "tap-1",
      episodeKey: "season-2:tap-1",
      currentTime: 240,
      resumeTime: 240,
      duration: 1200,
      updatedAt: 2000,
    });

    expect(getContinueWatching()).toHaveLength(2);
    expect(findContinueWatchingItem(
      "show-season-1",
      "Tập 1",
      "tap-1",
      "tmdb:900",
      "season-1:tap-1",
    )?.resumeTime).toBe(120);
    expect(findContinueWatchingItem(
      "show-season-2",
      "Tập 1",
      "tap-1",
      "tmdb:900",
      "season-2:tap-1",
    )?.resumeTime).toBe(240);
  });
});
