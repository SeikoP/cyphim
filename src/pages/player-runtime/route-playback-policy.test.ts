import { describe, expect, it } from "vitest";
import {
  carryOverSameMovieSessionState,
  createInitialPlaybackState,
  getPlaybackEpisodeIdentity,
  getPlaybackMovieIdentity,
  resolveCurrentPlaybackSourcePreference,
} from "./route-playback-policy";
import { createPlaybackRouteState } from "./utils";

const route = (params: Record<string, string>) => createPlaybackRouteState(new URLSearchParams({
  movieSlug: "phim-a",
  episodeName: "Tập 1",
  episodeSlug: "tap-1",
  ...params,
}));

describe("danh tính phát", () => {
  it("đổi server cùng tập vẫn là cùng một tập (không reset các server đã thử)", () => {
    expect(getPlaybackEpisodeIdentity(route({ serverName: "A" })))
      .toBe(getPlaybackEpisodeIdentity(route({ serverName: "B", m3u8Url: "https://x" })));
  });

  it("sang tập khác thì danh tính tập đổi, phim giữ nguyên", () => {
    const one = route({});
    const two = route({ episodeName: "Tập 2", episodeSlug: "tap-2" });
    expect(getPlaybackEpisodeIdentity(one)).not.toBe(getPlaybackEpisodeIdentity(two));
    expect(getPlaybackMovieIdentity(one)).toBe(getPlaybackMovieIdentity(two));
  });

  it("ưu tiên canonicalMovieKey cho phim nhiều mùa", () => {
    expect(getPlaybackMovieIdentity(route({ canonicalMovieKey: "tmdb:1" }))).toBe("tmdb:1");
  });
});

describe("carryOverSameMovieSessionState", () => {
  it("giữ hẹn giờ ngủ, chế độ rạp, tắt đèn và danh sách server khi sang tập tiếp", () => {
    const previous = {
      ...createInitialPlaybackState(route({}), false),
      sleepTimerMinutes: 30,
      sleepTimerRemainingSeconds: 1234,
      isTheaterMode: true,
      isLightsOff: true,
      brightnessLevel: 0.6,
      availableServers: [{ name: "Vietsub #1", items: [] }],
      autoplayCountdown: 3,
      playbackTime: 1400,
    };
    const next = carryOverSameMovieSessionState(
      previous,
      createInitialPlaybackState(route({ episodeName: "Tập 2", episodeSlug: "tap-2" }), false),
    );

    expect(next).toMatchObject({
      sleepTimerMinutes: 30,
      sleepTimerRemainingSeconds: 1234,
      isTheaterMode: true,
      isLightsOff: true,
      brightnessLevel: 0.6,
      availableServers: previous.availableServers,
    });
    // Trạng thái theo tập phải bắt đầu lại.
    expect(next.autoplayCountdown).toBe(0);
    expect(next.nextEpisode).toBeNull();
    expect(next.playbackTime).toBe(0);
    expect(next.phase).toBe("idle");
  });
});

describe("resolveCurrentPlaybackSourcePreference", () => {
  it("tập sau quay lại M3U8 dù tập trước đã tự chuyển sang embed do lỗi", () => {
    expect(resolveCurrentPlaybackSourcePreference(route({ m3u8Url: "https://x/a.m3u8" }))).toBe("direct");
  });

  it("giữ embed khi chính người xem chọn embed", () => {
    expect(resolveCurrentPlaybackSourcePreference(route({ sourcePreference: "embed", embedUrl: "https://e" }))).toBe("embed");
  });
});
