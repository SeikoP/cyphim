import { describe, expect, it } from "vitest";
import { parseHlsManifest, rewriteManifestToAbsoluteUrls } from "./hls-parser";

describe("hls parser", () => {
  it("parses master playlists into variants", () => {
    const manifest = parseHlsManifest(
      [
        "#EXTM3U",
        '#EXT-X-STREAM-INF:BANDWIDTH=1280000,RESOLUTION="1280x720"',
        "playlist_720.m3u8",
      ].join("\n"),
      "http://asset.localhost/offline/index.m3u8"
    );

    expect(manifest.isMasterPlaylist).toBe(true);
    expect(manifest.variants).toHaveLength(1);
    expect(manifest.variants[0].uri).toBe("http://asset.localhost/offline/playlist_720.m3u8");
  });

  it("rewrites relative segment and key urls to absolute paths", () => {
    const manifest = parseHlsManifest(
      [
        "#EXTM3U",
        '#EXT-X-KEY:METHOD=AES-128,URI="enc.key"',
        "#EXTINF:5,",
        "seg-000.ts",
      ].join("\n"),
      "http://asset.localhost/offline/index.m3u8"
    );

    const rewritten = rewriteManifestToAbsoluteUrls(manifest, "http://asset.localhost/offline/index.m3u8");
    expect(rewritten).toContain('URI="http://asset.localhost/offline/enc.key"');
    expect(rewritten).toContain("http://asset.localhost/offline/seg-000.ts");
  });
});
