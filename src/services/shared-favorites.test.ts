import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpcSpy } = vi.hoisted(() => ({
  rpcSpy: vi.fn(),
}));

vi.mock("../lib/supabase", () => ({
  supabase: {
    rpc: rpcSpy,
  },
}));

import { getSharedFavorites } from "./shared-favorites";

describe("shared favorites service", () => {
  beforeEach(() => {
    rpcSpy.mockReset();
  });

  it("normalizes aggregate rows from the shared favorites RPC", async () => {
    rpcSpy.mockResolvedValue({
      data: [
        {
          movie_slug: "one-piece",
          movie_name: "One Piece",
          origin_name: "ワンピース",
          poster_url: "poster-a.jpg",
          thumb_url: "thumb-a.jpg",
          current_episode: "Tập 1124",
          episode_current: "",
          favorite_count: "7",
          latest_favorited_at: "2026-04-27T10:00:00.000Z",
        },
      ],
      error: null,
    });

    const result = await getSharedFavorites(99);

    expect(rpcSpy).toHaveBeenCalledWith("get_shared_favorites", { p_limit: 24 });
    expect(result).toEqual([
      {
        movieSlug: "one-piece",
        movieName: "One Piece",
        originName: "ワンピース",
        posterUrl: "poster-a.jpg",
        thumbUrl: "thumb-a.jpg",
        currentEpisode: "Tập 1124",
        episodeCurrent: "",
        favoriteCount: 7,
        latestFavoritedAt: "2026-04-27T10:00:00.000Z",
      },
    ]);
  });

  it("throws when the shared favorites RPC fails", async () => {
    rpcSpy.mockResolvedValue({
      data: null,
      error: new Error("rpc failed"),
    });

    await expect(getSharedFavorites(6)).rejects.toThrow("rpc failed");
  });
});
