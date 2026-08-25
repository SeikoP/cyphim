import { describe, expect, it } from "vitest";
import { chooseOfflineDownloadSource, inferOfflineSourceType } from "./offline-source";

describe("offline HLS source selection", () => {
  it("selects m3u8 when embed and HLS are both available", () => {
    expect(chooseOfflineDownloadSource({
      link_embed: "https://embed.example/watch/123",
      link_m3u8: "https://cdn.example/master.m3u8",
    })).toEqual({
      status: "downloadable-hls",
      reason: "Nguồn HLS/m3u8 có thể tải để xem offline trong ứng dụng.",
      downloadable: true,
      sourceUrl: "https://cdn.example/master.m3u8",
      kind: "hls",
      sourceType: "hls",
    });
  });

  it("rejects embed-only episodes", () => {
    expect(chooseOfflineDownloadSource({
      link_embed: "https://embed.example/watch/123",
      link_m3u8: "",
    })).toEqual({
      status: "missing-hls-source",
      reason: "Tập này chỉ có nguồn embed nên không hỗ trợ tải offline.",
      downloadable: false,
      sourceUrl: "",
      kind: "hls",
      sourceType: "hls",
    });
  });

  it("rejects direct media URLs in the m3u8 field", () => {
    expect(chooseOfflineDownloadSource({
      link_embed: "",
      link_m3u8: "https://cdn.example/video.mp4?download=1",
    })).toEqual({
      status: "missing-hls-source",
      reason: "Tập này không có nguồn HLS/m3u8 để tải offline.",
      downloadable: false,
      sourceUrl: "",
      kind: "hls",
      sourceType: "hls",
    });
  });

  it("recognizes only HLS retry sources", () => {
    expect(inferOfflineSourceType("https://cdn.example/master.m3u8", "hls")).toBe("hls");
    expect(inferOfflineSourceType("https://cdn.example/video.mp4", "media")).toBeNull();
    expect(inferOfflineSourceType("https://embed.example/watch/123", "media")).toBeNull();
  });
});
