import { beforeEach, describe, expect, it } from "vitest";
import {
  beginOfflineDownload,
  canOpenOfflineItemExternally,
  completeOfflineDownload,
  getOfflineDownloads,
  inferOfflineDownloadKind,
  needsOfflineRemuxRedownload,
  updateOfflineDownload,
} from "./offline-downloads";

describe("offline downloads", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("marks completed downloads as hls when backend returns a manifest path", () => {
    const task = beginOfflineDownload({
      movieSlug: "movie-a",
      movieName: "Movie A",
      episodeName: "Tap 1",
      sourceUrl: "https://cdn.example/watch?id=123",
      sourceType: "embed",
      kind: "media",
    });

    completeOfflineDownload(task.id, {
      filePath: "C:\\Users\\Admin\\Downloads\\CyPhim\\movie-a_hls\\index.m3u8",
      storageFormat: "hls-folder",
      streamKind: "hls",
      playbackMode: "external-only",
    });

    const saved = getOfflineDownloads()[0];
    expect(saved.kind).toBe("hls");
    expect(saved.storageFormat).toBe("hls-folder");
    expect(saved.filePath).toContain("index.m3u8");
  });

  it("prefers manifest file paths when inferring playback kind", () => {
    const kind = inferOfflineDownloadKind({
      kind: "media",
      sourceUrl: "https://cdn.example/watch?id=123",
      filePath: "C:\\Users\\Admin\\Downloads\\CyPhim\\movie-a_hls\\index.m3u8",
    });

    expect(kind).toBe("hls");
  });

  it("only allows Android external open for completed media files", () => {
    expect(canOpenOfflineItemExternally({
      status: "completed",
      playbackMode: "external-only",
      storageFormat: "media-file",
      streamKind: "media",
    })).toBe(true);

    expect(canOpenOfflineItemExternally({
      status: "completed",
      playbackMode: "external-only",
      storageFormat: "hls-folder",
      streamKind: "hls",
    })).toBe(false);
  });

  it("marks HLS fallback downloads as needing remux redownload", () => {
    expect(needsOfflineRemuxRedownload({
      status: "completed",
      playbackMode: "external-only",
      storageFormat: "hls-folder",
      streamKind: "hls",
    })).toBe(true);

    expect(needsOfflineRemuxRedownload({
      status: "completed",
      playbackMode: "external-only",
      storageFormat: "media-file",
      streamKind: "media",
    })).toBe(false);
  });

  it("keeps active progress monotonic when native stages emit lower percentages", () => {
    const task = beginOfflineDownload({
      movieSlug: "movie-a",
      movieName: "Movie A",
      episodeName: "Tap 1",
      sourceUrl: "https://cdn.example/master.m3u8",
      sourceType: "hls",
      kind: "hls",
    });

    updateOfflineDownload(task.id, { progressPercent: 90, progressStage: "downloading" });
    updateOfflineDownload(task.id, { progressPercent: 91, progressStage: "remuxing" });
    updateOfflineDownload(task.id, { progressPercent: 80, progressStage: "remuxing" });

    expect(getOfflineDownloads()[0].progressPercent).toBe(91);
  });

  it("keeps same-label episodes separate when episode slugs differ", () => {
    const first = beginOfflineDownload({
      movieSlug: "movie-a",
      movieName: "Movie A",
      episodeName: "Tap 1",
      episodeSlug: "server-a-tap-1",
      sourceUrl: "https://cdn.example/server-a/tap-1.m3u8",
      sourceType: "hls",
      kind: "hls",
    });

    const second = beginOfflineDownload({
      movieSlug: "movie-a",
      movieName: "Movie A",
      episodeName: "Tap 1",
      episodeSlug: "server-b-tap-1",
      sourceUrl: "https://cdn.example/server-b/tap-1.m3u8",
      sourceType: "hls",
      kind: "hls",
    });

    const saved = getOfflineDownloads();
    expect(saved).toHaveLength(2);
    expect(new Set(saved.map((item) => item.id))).toEqual(new Set([first.id, second.id]));
    expect(saved.map((item) => item.episodeSlug).sort()).toEqual(["server-a-tap-1", "server-b-tap-1"]);
  });
});
