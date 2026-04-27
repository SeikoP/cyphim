import { describe, expect, it } from "vitest";
import { chooseOfflineDownloadSource, inferOfflineSourceType } from "./offline-source";

describe("offline source selection", () => {
  it("prefers embed over m3u8 for offline downloads", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "https://embed.example/watch/123",
      link_m3u8: "https://cdn.example/master.m3u8",
    });

    expect(source).toEqual({
      status: "downloadable-via-embed",
      reason: "Có thể tải qua nguồn embed.",
      downloadable: true,
      sourceUrl: "https://embed.example/watch/123",
      kind: "media",
      sourceType: "embed",
    });
  });

  it("marks hls-only sources as downloadable when embed is unavailable", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "",
      link_m3u8: "https://cdn.example/master.m3u8",
    });

    expect(source).toEqual({
      status: "downloadable-hls",
      reason: "Chỉ có nguồn HLS/m3u8.",
      downloadable: true,
      sourceUrl: "https://cdn.example/master.m3u8",
      kind: "hls",
      sourceType: "hls",
    });
  });

  it("accepts direct media url when api source is already a file", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "",
      link_m3u8: "https://cdn.example/video.mp4?download=1",
    });

    expect(source).toEqual({
      status: "downloadable-direct-media",
      reason: "Nguồn đã là file media trực tiếp.",
      downloadable: true,
      sourceUrl: "https://cdn.example/video.mp4?download=1",
      kind: "media",
      sourceType: "media",
    });
  });

  it("prefers m3u8 on android when both embed and hls are available", () => {
    const source = chooseOfflineDownloadSource(
      {
        link_embed: "https://embed.example/watch/123",
        link_m3u8: "https://cdn.example/master.m3u8",
      },
      { androidNativeExternalPlayback: true }
    );

    expect(source).toEqual({
      status: "downloadable-hls",
      reason: "Sẽ tải dữ liệu HLS rồi remux thành file media để mở bằng ứng dụng khác.",
      downloadable: true,
      sourceUrl: "https://cdn.example/master.m3u8",
      kind: "hls",
      sourceType: "hls",
    });
  });

  it("prefers direct media over embed on android when m3u8 field is already a media file", () => {
    const source = chooseOfflineDownloadSource(
      {
        link_embed: "https://embed.example/watch/123",
        link_m3u8: "https://cdn.example/video.mp4?download=1",
      },
      { androidNativeExternalPlayback: true }
    );

    expect(source).toEqual({
      status: "downloadable-direct-media",
      reason: "Nguồn đã là file media trực tiếp.",
      downloadable: true,
      sourceUrl: "https://cdn.example/video.mp4?download=1",
      kind: "media",
      sourceType: "media",
    });
  });

  it("falls back to direct media on android when embed is unavailable", () => {
    const source = chooseOfflineDownloadSource(
      {
        link_embed: "",
        link_m3u8: "https://cdn.example/video.mp4?download=1",
      },
      { androidNativeExternalPlayback: true }
    );

    expect(source).toEqual({
      status: "downloadable-direct-media",
      reason: "Nguồn đã là file media trực tiếp.",
      downloadable: true,
      sourceUrl: "https://cdn.example/video.mp4?download=1",
      kind: "media",
      sourceType: "media",
    });
  });

  it("accepts hls-only source for android native download", () => {
    const source = chooseOfflineDownloadSource(
      {
        link_embed: "",
        link_m3u8: "https://cdn.example/master.m3u8",
      },
      { androidNativeExternalPlayback: true }
    );

    expect(source).toEqual({
      status: "downloadable-hls",
      reason: "Sẽ tải dữ liệu HLS rồi remux thành file media để mở bằng ứng dụng khác.",
      downloadable: true,
      sourceUrl: "https://cdn.example/master.m3u8",
      kind: "hls",
      sourceType: "hls",
    });
  });

  it("disables android offline when only embed is available", () => {
    const source = chooseOfflineDownloadSource(
      {
        link_embed: "https://embed.example/watch/123",
        link_m3u8: "",
      },
      { androidNativeExternalPlayback: true }
    );

    expect(source).toEqual({
      status: "unsupported-android-embed",
      reason: "Android offline hiện chưa hỗ trợ ổn định nguồn chỉ có embed. Cần m3u8 để tải và remux ra file media.",
      downloadable: false,
      sourceUrl: "https://embed.example/watch/123",
      kind: "media",
      sourceType: "embed",
    });
  });

  it("returns null when no playable offline source exists", () => {
    const source = chooseOfflineDownloadSource({
      link_embed: "",
      link_m3u8: "",
    });

    expect(source).toEqual({
      status: "missing-source",
      reason: "Không có nguồn tải phù hợp.",
      downloadable: false,
      sourceUrl: "",
      kind: "media",
      sourceType: "media",
    });
  });

  it("infers embed retry source correctly", () => {
    expect(inferOfflineSourceType("https://embed.example/watch/123", "media")).toBe("embed");
    expect(inferOfflineSourceType("https://cdn.example/video.mp4", "media")).toBe("media");
    expect(inferOfflineSourceType("https://cdn.example/master.m3u8", "media")).toBe("hls");
  });
});
