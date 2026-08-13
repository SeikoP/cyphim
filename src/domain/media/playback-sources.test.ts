import { describe, expect, it } from "vitest";
import {
  isPlayableEpisode,
  normalizeAvailableServers,
  pickEpisodeForServer,
  resolveServerSelection,
} from "./playback-sources";

describe("media playback source normalization", () => {
  it("normalizes provider server_data and filters empty servers", () => {
    const servers = normalizeAvailableServers({
      episodes: [
        {
          server_name: "Server 1",
          server_data: [
            { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/s1-e1.m3u8" },
          ],
        },
        {
          server_name: "Trống",
          server_data: [],
        },
      ],
    });

    expect(servers).toEqual([
      {
        name: "Server 1",
        items: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/s1-e1.m3u8" },
        ],
      },
    ]);
  });

  it("selects the preferred server and matching episode", () => {
    const servers = normalizeAvailableServers({
      episodes: [
        {
          server_name: "Server 1",
          server_data: [
            { name: "Tập 2", slug: "tap-2", link_m3u8: "https://stream.example/s1-e2.m3u8" },
          ],
        },
        {
          server_name: "Server 2",
          server_data: [
            { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/s2-e2" },
          ],
        },
      ],
    });

    const { selectedServer, selectedEpisode } = resolveServerSelection(servers, {
      preferredServerName: "Server 2",
      episodeName: "Tập 2",
      episodeSlug: "tap-2",
    });

    expect(selectedServer?.name).toBe("Server 2");
    expect(selectedEpisode?.link_embed).toBe("https://embed.example/s2-e2");
  });

  it("falls back to the first playable episode when switching server", () => {
    const picked = pickEpisodeForServer(
      {
        name: "Server B",
        items: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/b-e1.m3u8" },
          { name: "Tập 3", slug: "tap-3" },
        ],
      },
      "Tập 2",
      "tap-2"
    );

    expect(picked?.slug).toBe("tap-1");
  });

  it("matches episodes by normalized episode key when source slugs use different formats", () => {
    const servers = normalizeAvailableServers({
      episodes: [
        {
          server_name: "PhimAPI · Vietsub",
          items: [
            { name: "1", slug: "tap-1", episodeKey: "tap-1", link_m3u8: "https://phimapi.example/e1.m3u8" },
          ],
        },
        {
          server_name: "Nguồn phụ · Vietsub",
          items: [
            { name: "Tập 01", slug: "tap-01", episodeKey: "tap-1", link_m3u8: "https://media.example/e1.m3u8" },
          ],
        },
      ],
    });

    const { selectedEpisode } = resolveServerSelection(servers, {
      preferredServerName: "Nguồn phụ · Vietsub",
      episodeName: "1",
      episodeSlug: "tap-1",
      requirePlayable: true,
    });

    expect(selectedEpisode?.link_m3u8).toBe("https://media.example/e1.m3u8");
  });

  it("treats embed and m3u8 episodes as playable", () => {
    expect(isPlayableEpisode({ name: "Tập 1", link_embed: "https://embed.example" })).toBe(true);
    expect(isPlayableEpisode({ name: "Tập 2", link_m3u8: "https://stream.example/video.m3u8" })).toBe(true);
    expect(isPlayableEpisode({ name: "Tập 3" })).toBe(false);
  });
});
