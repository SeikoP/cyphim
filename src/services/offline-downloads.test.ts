import { beforeEach, describe, expect, it } from "vitest";
import {
  beginOfflineDownload,
  completeOfflineDownload,
  getOfflineDownloads,
  inferOfflineDownloadKind,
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
      kind: "media",
    });

    completeOfflineDownload(task.id, "C:\\Users\\Admin\\Downloads\\CyPhim\\movie-a_hls\\index.m3u8");

    const saved = getOfflineDownloads()[0];
    expect(saved.kind).toBe("hls");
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
});
