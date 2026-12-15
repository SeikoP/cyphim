// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { findContinueWatchingItem, upsertContinueWatching, type ContinueWatchingItem } from "../../services/library";
import { resolveSeasonEpisodeKey } from "../../lib/episode-identity";
import type { EpisodeItem } from "../../types/movie";
import { createEpisodePlayerSearchParams } from "../player-route";
import { buildEpisodeSwitchSearchParams } from "./episode-switch-state";
import { createPlaybackRouteState, getPlaybackResumeTime, type PlaybackRouteState } from "./utils";

// Luồng người dùng báo lỗi: xem gần hết tập 1 → bấm "Tập tiếp" → tập 2 nhảy tới mốc cuối tập 1.
const ep1: EpisodeItem = { name: "Tập 1", slug: "tap-1", episodeKey: "tap-1", link_m3u8: "https://cdn/1.m3u8", link_embed: "" };
const ep2: EpisodeItem = { name: "Tập 2", slug: "tap-2", episodeKey: "tap-2", link_m3u8: "https://cdn/2.m3u8", link_embed: "" };

function openEpisodeOne(seasonNumber?: number) {
  return createEpisodePlayerSearchParams({
    movieSlug: "phim-a",
    canonicalMovieKey: "phim-a",
    seasonNumber,
    episodeKey: resolveSeasonEpisodeKey(ep1.name, ep1.slug, seasonNumber),
    movieName: "Phim A",
    posterUrl: "",
    serverName: "Vietsub #1",
    episode: ep1,
  });
}

function saveProgress(route: PlaybackRouteState, currentTime: number, duration: number) {
  const item: ContinueWatchingItem = {
    movieSlug: route.movieSlug,
    canonicalMovieKey: route.canonicalMovieKey || undefined,
    seasonNumber: route.seasonNumber,
    movieName: route.movieName,
    posterUrl: "",
    episodeName: route.episodeName,
    episodeSlug: route.episodeSlug,
    episodeKey: route.episodeKey || resolveSeasonEpisodeKey(route.episodeName, route.episodeSlug, route.seasonNumber),
    currentTime,
    resumeTime: currentTime,
    duration,
    updatedAt: Date.now(),
  };
  upsertContinueWatching(item, { forceKeep: true });
}

function lookupResume(route: PlaybackRouteState) {
  return findContinueWatchingItem(
    route.movieSlug,
    route.episodeName,
    route.episodeSlug,
    route.canonicalMovieKey || undefined,
    route.episodeKey || resolveSeasonEpisodeKey(route.episodeName, route.episodeSlug, route.seasonNumber),
  );
}

function switchTo(params: URLSearchParams, episode: EpisodeItem) {
  return createPlaybackRouteState(buildEpisodeSwitchSearchParams({
    searchParams: params,
    targetEpisode: episode,
    targetServerName: "Vietsub #1",
    sourcePreference: "direct",
  }));
}

describe("chuyển sang tập tiếp sau khi xem gần hết tập trước", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it.each([
    ["phim có mùa", 1],
    ["phim không có mùa", undefined],
  ])("%s: tập 2 không lấy mốc xem của tập 1", (_label, season) => {
    const params = openEpisodeOne(season);
    const episodeOneRoute = createPlaybackRouteState(params);
    saveProgress(episodeOneRoute, 1300, 1440); // đang ở phần credit, chưa tính là "xong"

    const episodeTwoRoute = switchTo(params, ep2);

    expect(episodeTwoRoute.episodeName).toBe("Tập 2");
    expect(lookupResume(episodeTwoRoute)).toBeNull();
    expect(episodeTwoRoute.resumeAt).toBe(0);
  });

  it("tiến độ tập 2 được lưu riêng, không ghi đè tập 1", () => {
    const params = openEpisodeOne(1);
    const episodeOneRoute = createPlaybackRouteState(params);
    saveProgress(episodeOneRoute, 1300, 1440);

    const episodeTwoRoute = switchTo(params, ep2);
    saveProgress(episodeTwoRoute, 42, 1440);

    expect(lookupResume(episodeOneRoute)?.resumeTime).toBe(1300);
    expect(lookupResume(episodeTwoRoute)?.resumeTime).toBe(42);
  });

  it("giữ cùng định dạng key mùa với link mở từ trang chi tiết", () => {
    const params = openEpisodeOne(2);
    const episodeTwoRoute = switchTo(params, ep2);
    expect(episodeTwoRoute.episodeKey).toBe("season-2:tap-2");

    // Tiến độ tập 2 lưu từ trang chi tiết (key mùa) vẫn được tìm thấy sau khi bấm "Tập tiếp".
    const fromDetail = createEpisodePlayerSearchParams({
      movieSlug: "phim-a",
      canonicalMovieKey: "phim-a",
      seasonNumber: 2,
      episodeKey: resolveSeasonEpisodeKey(ep2.name, ep2.slug, 2),
      movieName: "Phim A",
      posterUrl: "",
      serverName: "Vietsub #1",
      episode: ep2,
    });
    saveProgress(createPlaybackRouteState(fromDetail), 600, 1440);
    expect(lookupResume(episodeTwoRoute)?.resumeTime).toBe(600);
  });

  it("quay lại tập đã xem xong thì phát từ đầu, không nhảy tới cuối", () => {
    const params = openEpisodeOne();
    const route = createPlaybackRouteState(params);
    saveProgress(route, 1435, 1440);
    const item = lookupResume(route);
    expect(item).not.toBeNull();
    expect(getPlaybackResumeTime(item!)).toBe(0);
  });

  it("tập đang xem dở vẫn tiếp tục đúng mốc", () => {
    const params = openEpisodeOne();
    const route = createPlaybackRouteState(params);
    saveProgress(route, 700, 1440);
    expect(getPlaybackResumeTime(lookupResume(route)!)).toBe(700);
  });
});

describe("createPlaybackRouteState seasonNumber", () => {
  it.each([
    ["", undefined],
    ["  ", undefined],
    ["abc", undefined],
    ["-1", undefined],
    ["0", 0],
    ["3", 3],
  ])("seasonNumber=%j → %j", (raw, expected) => {
    expect(createPlaybackRouteState(new URLSearchParams({ seasonNumber: raw })).seasonNumber).toBe(expected);
  });

  it("thiếu seasonNumber → undefined", () => {
    expect(createPlaybackRouteState(new URLSearchParams()).seasonNumber).toBeUndefined();
  });
});
