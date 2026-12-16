import { describe, expect, it } from "vitest";
import { normalizeEpisodeKey } from "../../lib/episode-identity";
import { findEpisodeInServer } from "./playback-sources";
import { alignSupplementalServers, isSupplementalServer, mergeSupplementalServers } from "./supplemental-servers";

const primary = [{
  name: "Vietsub",
  items: [
    { name: "Tập 01", slug: "tap-01", link_m3u8: "https://a/1.m3u8" },
    { name: "Tập 02", slug: "tap-02", link_m3u8: "https://a/2.m3u8" },
  ],
}];

const extra = [{
  name: "Vietsub #1",
  items: [
    { name: "1", slug: "tap-1", link_m3u8: "https://b/1.m3u8", source: "nguonc" as const },
    { name: "2", slug: "tap-2", link_m3u8: "", link_embed: "", source: "nguonc" as const },
    { name: "1181", slug: "tap-1181", link_m3u8: "https://b/1181.m3u8", source: "nguonc" as const },
  ],
}];

describe("server từ nguồn phụ", () => {
  it("giữ đúng danh tính tập của PhimAPI để lịch sử xem không bị tách", () => {
    const [server] = alignSupplementalServers(primary, extra, "Nguồn 2");
    expect(server.name).toBe("Vietsub #1 · Nguồn 2");
    expect(server.items[0]).toMatchObject({ name: "Tập 01", slug: "tap-01", link_m3u8: "https://b/1.m3u8" });
    expect(findEpisodeInServer(server, "Tập 01", "tap-01")?.link_m3u8).toBe("https://b/1.m3u8");
  });

  it("bỏ tập không có link và giữ tập PhimAPI chưa có", () => {
    const [server] = alignSupplementalServers(primary, extra, "Nguồn 2");
    expect(server.items.map((item) => item.episodeKey)).toEqual(["tap-1", normalizeEpisodeKey("1181", "tap-1181")]);
  });

  it("gộp sau server PhimAPI và nhận diện được server nguồn phụ", () => {
    const aligned = alignSupplementalServers(primary, extra, "Nguồn 2");
    const merged = mergeSupplementalServers(primary, aligned);
    expect(merged.map((server) => server.name)).toEqual(["Vietsub", "Vietsub #1 · Nguồn 2"]);
    expect(merged.map(isSupplementalServer)).toEqual([false, true]);
    expect(mergeSupplementalServers(merged, aligned)).toHaveLength(2);
  });
});
