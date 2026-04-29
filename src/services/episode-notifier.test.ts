// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  favorites: [{ slug: "movie-complete", name: "Movie Complete" }],
  trackerEntry: {
    movieSlug: "movie-complete",
    lastKnownEpisode: "Tập 10",
    lastSeenEpisode: "Tập 9",
    updatedAt: 1,
    hasNewEpisode: true,
  },
  syncedEntry: {
    movieSlug: "movie-complete",
    lastKnownEpisode: "Tập 10",
    lastSeenEpisode: "Tập 9",
    updatedAt: 2,
    hasNewEpisode: true,
  },
}));

const getMovieDetailSpy = vi.hoisted(() =>
  vi.fn(async () => ({
    movie: {
      name: "Movie Complete",
      episode_current: "Full",
      poster_url: "",
      thumb_url: "",
    },
    episodes: [{ items: [{ name: "Tập 10" }] }],
  }))
);
const addAppNotificationSpy = vi.hoisted(() => vi.fn());
const sendNotificationSpy = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("./api", () => ({
  getMovieDetail: getMovieDetailSpy,
}));

vi.mock("./app-notifications", () => ({
  addAppNotification: addAppNotificationSpy,
}));

vi.mock("./library", () => ({
  getFavorites: () => state.favorites,
}));

vi.mock("../runtime/content/episode-tracker", () => ({
  getEpisodeTrackerEntry: () => state.trackerEntry,
  syncLatestEpisode: () => state.syncedEntry,
}));

vi.mock("@tauri-apps/plugin-notification", () => ({
  sendNotification: sendNotificationSpy,
}));

import { startEpisodeNotifier, stopEpisodeNotifier } from "./episode-notifier";

describe("episode notifier", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    getMovieDetailSpy.mockClear();
    addAppNotificationSpy.mockClear();
    sendNotificationSpy.mockClear();
    stopEpisodeNotifier();
  });

  it("skips app notifications for completed series", async () => {
    startEpisodeNotifier();

    await vi.advanceTimersByTimeAsync(5000);

    expect(getMovieDetailSpy).toHaveBeenCalledWith("movie-complete");
    expect(addAppNotificationSpy).not.toHaveBeenCalled();
    expect(sendNotificationSpy).not.toHaveBeenCalled();
  });
});
