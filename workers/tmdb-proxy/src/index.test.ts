import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./index";

const env = {
  TMDB_TOKEN: "server-only-token",
  TMDB_RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
  SCHEDULE_RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: true }) },
};

describe("TMDB proxy worker", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("forwards allowed TMDB requests with the query and Worker secret", async () => {
    const upstream = vi.fn().mockResolvedValue(new Response('{"results":[]}', { status: 200 }));
    vi.stubGlobal("fetch", upstream);

    const response = await worker.fetch(
      new Request("https://proxy.example/3/trending/all/week?language=vi-VN"),
      env,
    );

    expect(upstream).toHaveBeenCalledWith(
      "https://api.themoviedb.org/3/trending/all/week?language=vi-VN",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer server-only-token" }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("rejects unsafe methods and paths", async () => {
    const post = await worker.fetch(
      new Request("https://proxy.example/3/trending/all/week", { method: "POST" }),
      env,
    );
    const invalidPath = await worker.fetch(new Request("https://proxy.example/not-tmdb"), env);

    expect(post.status).toBe(405);
    expect(invalidPath.status).toBe(400);
  });

  it("rejects rate-limited TMDB requests before calling upstream", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const limitedEnv = {
      ...env,
      TMDB_RATE_LIMITER: { limit: vi.fn().mockResolvedValue({ success: false }) },
    };

    const response = await worker.fetch(
      new Request("https://proxy.example/3/trending/all/week", {
        headers: { "CF-Connecting-IP": "203.0.113.10" },
      }),
      limitedEnv,
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(upstream).not.toHaveBeenCalled();
    expect(limitedEnv.TMDB_RATE_LIMITER.limit).toHaveBeenCalledWith({ key: "tmdb:203.0.113.10" });
  });

  it("returns upcoming episodes for a bounded set of TV ids", async () => {
    const upstreamPayload = JSON.stringify({
      id: 296206,
      name: "Agent Kim Reactivated",
      next_episode_to_air: {
        episode_number: 7,
        season_number: 1,
        air_date: "2026-07-17",
      },
      last_episode_to_air: null,
    });
    const upstream = vi.fn().mockImplementation(() => Promise.resolve(new Response(upstreamPayload, { status: 200 })));
    vi.stubGlobal("fetch", upstream);

    const response = await worker.fetch(
      new Request("https://proxy.example/schedule?ids=296206,296206,42&language=vi-VN"),
      env,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store, no-cache, must-revalidate");
    await expect(response.json()).resolves.toEqual({
      results: [{
        id: 296206,
        name: "Agent Kim Reactivated",
        nextEpisode: {
          episodeNumber: 7,
          seasonNumber: 1,
          airDate: "2026-07-17",
        },
        lastEpisode: null,
      }],
    });
    expect(upstream).toHaveBeenCalledTimes(2);
    expect(upstream).toHaveBeenCalledWith(
      "https://api.themoviedb.org/3/tv/296206?language=vi-VN",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer server-only-token" }),
      }),
    );
  });
});
