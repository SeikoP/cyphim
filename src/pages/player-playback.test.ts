import { describe, expect, it, vi } from "vitest";
import { normalizeAvailableServers, pickEpisodeForServer, resolveServerSelection, tryEnterPlayerFullscreen } from "./player-playback";

describe("player playback helpers", () => {
  it("hydrates the matching server and episode even when source was already resolved", () => {
    const servers = normalizeAvailableServers({
      episodes: [
        {
          server_name: "Server 1",
          server_data: [
            { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/s1-e1.m3u8" },
            { name: "Tập 2", slug: "tap-2", link_m3u8: "https://stream.example/s1-e2.m3u8" },
          ],
        },
        {
          server_name: "Server 2",
          server_data: [
            { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/s2-e1.m3u8" },
            { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/s2-e2" },
          ],
        },
      ],
    });

    const { selectedServer, selectedEpisode } = resolveServerSelection(servers, {
      preferredServerName: "Server 2",
      episodeName: "Tập 2",
      episodeSlug: "tap-2",
      requirePlayable: false,
      fallbackToFirstPlayable: false,
    });

    expect(selectedServer?.name).toBe("Server 2");
    expect(selectedEpisode?.slug).toBe("tap-2");
  });

  it("keeps the same episode when switching server", () => {
    const picked = pickEpisodeForServer(
      {
        name: "Server B",
        items: [
          { name: "Tập 1", slug: "tap-1", link_m3u8: "https://stream.example/b-e1.m3u8" },
          { name: "Tập 2", slug: "tap-2", link_embed: "https://embed.example/b-e2" },
        ],
      },
      "Tập 2",
      "tap-2"
    );

    expect(picked?.slug).toBe("tap-2");
  });

  it("falls back to the first playable episode when the target episode does not exist on the new server", () => {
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

  it("does not report fullscreen success when every platform API fails", async () => {
    const result = await tryEnterPlayerFullscreen({
      element: {
        requestFullscreen: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
      video: null,
      allowVideoFallback: true,
    });

    expect(result).toBeNull();
  });

  it("uses the video fallback only when it actually succeeds", async () => {
    const result = await tryEnterPlayerFullscreen({
      element: {
        requestFullscreen: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
      video: {
        webkitEnterFullscreen: vi.fn(),
      },
      allowVideoFallback: true,
    });

    expect(result).toBe("video");
  });
});
