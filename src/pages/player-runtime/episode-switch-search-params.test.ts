import { describe, expect, it } from "vitest";
import { buildEpisodeSwitchSearchParams } from "./episode-switch-state";
import { createPlaybackRouteState } from "./utils";

const base = () => new URLSearchParams({
  movieSlug: "phim-a",
  episodeName: "Tập 1",
  episodeSlug: "tap-1",
  episodeKey: "tap-1",
  m3u8Url: "https://x/1.m3u8",
  completed: "1",
  resumeAt: "3000",
});

describe("buildEpisodeSwitchSearchParams", () => {
  it("đổi episodeKey sang tập mới để không đọc tiến độ của tập trước", () => {
    const next = buildEpisodeSwitchSearchParams({
      searchParams: base(),
      targetEpisode: { name: "Tập 2", slug: "tap-2", episodeKey: "tap-2", link_m3u8: "https://x/2.m3u8", link_embed: "" },
      targetServerName: "Vietsub #1",
      sourcePreference: "direct",
    });
    expect(next.get("episodeKey")).toBe("tap-2");
    expect(next.get("episodeName")).toBe("Tập 2");
    expect(next.get("resumeAt")).toBe("0");
    expect(next.has("completed")).toBe(false);
  });

  it("xoá episodeKey cũ khi tập mới không có key", () => {
    const next = buildEpisodeSwitchSearchParams({
      searchParams: base(),
      targetEpisode: { name: "Tập 2", slug: "tap-2", link_m3u8: "https://x/2.m3u8", link_embed: "" },
      targetServerName: "Vietsub #1",
      sourcePreference: "direct",
    });
    expect(next.has("episodeKey")).toBe(false);
    expect(createPlaybackRouteState(next).episodeKey).toBe("");
  });
});
