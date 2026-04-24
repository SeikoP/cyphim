import { describe, expect, it } from "vitest";
import { chooseOfflineDownloadSource, inferOfflineSourceType } from "./offline-source";

describe("offline source selection", () => {
  it("prefers embed over m3u8 for offline downloads", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "https://embed.example/watch/123",
      link_m3u8: "https://cdn.example/master.m3u8",
    });

    expect(source).toEqual({
      sourceUrl: "https://embed.example/watch/123",
      kind: "media",
      sourceType: "embed",
    });
  });

  it("does not fall back to hls when embed is unavailable", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "",
      link_m3u8: "https://cdn.example/master.m3u8",
    });

    expect(source).toBeNull();
  });

  it("accepts direct media url when api source is already a file", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "",
      link_m3u8: "https://cdn.example/video.mp4?download=1",
    });

    expect(source).toEqual({
      sourceUrl: "https://cdn.example/video.mp4?download=1",
      kind: "media",
      sourceType: "media",
    });
  });

  it("keeps android direct download on real media files only", () => {
    const source = chooseOfflineDownloadSource(
      {
        link_embed: "https://embed.example/watch/123",
        link_m3u8: "https://cdn.example/master.m3u8",
      },
      { androidDirectOnly: true }
    );

    expect(source).toBeNull();
  });

  it("accepts direct media url for android direct download", () => {
    const source = chooseOfflineDownloadSource(
      {
        link_embed: "https://embed.example/watch/123",
        link_m3u8: "https://cdn.example/video.mp4?download=1",
      },
      { androidDirectOnly: true }
    );

    expect(source).toEqual({
      sourceUrl: "https://cdn.example/video.mp4?download=1",
      kind: "media",
      sourceType: "media",
    });
  });

  it("returns null when no playable offline source exists", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "",
      link_m3u8: "",
    });

    expect(source).toBeNull();
  });

  it("infers embed retry source correctly", () => {
    expect(inferOfflineSourceType("https://embed.example/watch/123", "media")).toBe("embed");
    expect(inferOfflineSourceType("https://cdn.example/video.mp4", "media")).toBe("media");
    expect(inferOfflineSourceType("https://cdn.example/master.m3u8", "media")).toBe("hls");
  });
});
