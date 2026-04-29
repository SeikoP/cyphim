import { beforeEach, describe, expect, it } from "vitest";
import type { AppRuntimeStatus } from "../status/runtime-status";
import { setRuntimeStatus } from "../status/runtime-status";
import { setActiveStorageUserId } from "../storage/user-scope";
import { getEpisodeTrackerEntry, getEpisodeTrackerSnapshot, hasTrackedNewEpisode, markEpisodeAsSeen, syncLatestEpisode } from "./episode-tracker";

function setMockRuntime(device: "android" | "desktop") {
  setRuntimeStatus({
    config: {
      device,
      uiProfile: device === "android" ? "android-compact" : "default",
    },
    capabilities: {
      offlineDownload: device === "android",
    },
    issues: [],
    warningMessage: null,
    initializedAt: Date.now(),
  } as unknown as AppRuntimeStatus);
}

describe("episode tracker", () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveStorageUserId(null);
    setMockRuntime("desktop");
  });

  it("keeps tracker state isolated per storage scope", () => {
    syncLatestEpisode("movie-1", "Tập 12");
    markEpisodeAsSeen("movie-1", "Tập 11");

    expect(getEpisodeTrackerEntry("movie-1")?.hasNewEpisode).toBe(true);

    setActiveStorageUserId("user-1");
    expect(getEpisodeTrackerEntry("movie-1")).toBeNull();

    syncLatestEpisode("movie-1", "Tập 13");
    expect(getEpisodeTrackerEntry("movie-1")?.hasNewEpisode).toBe(false);

    setActiveStorageUserId(null);
    expect(getEpisodeTrackerEntry("movie-1")?.hasNewEpisode).toBe(true);
  });

  it("suppresses new-episode signals for guest Android while preserving logged-in behavior", () => {
    setMockRuntime("android");

    syncLatestEpisode("movie-guest", "Tập 20");
    markEpisodeAsSeen("movie-guest", "Tập 19");

    expect(getEpisodeTrackerEntry("movie-guest")?.hasNewEpisode).toBe(false);
    expect(hasTrackedNewEpisode("movie-guest")).toBe(false);

    setActiveStorageUserId("user-9");
    syncLatestEpisode("movie-user", "Tập 20");
    markEpisodeAsSeen("movie-user", "Tập 19");

    expect(getEpisodeTrackerEntry("movie-user")?.hasNewEpisode).toBe(true);
    expect(hasTrackedNewEpisode("movie-user")).toBe(true);
  });

  it("returns a stable masked snapshot for guest Android subscribers", () => {
    setMockRuntime("android");

    syncLatestEpisode("movie-guest", "Tập 20");
    markEpisodeAsSeen("movie-guest", "Tập 19");

    const firstSnapshot = getEpisodeTrackerSnapshot();
    const secondSnapshot = getEpisodeTrackerSnapshot();

    expect(firstSnapshot).toBe(secondSnapshot);
    expect(firstSnapshot["movie-guest"]?.hasNewEpisode).toBe(false);
  });

  it("does not infer a new episode from display text alone", () => {
    expect(hasTrackedNewEpisode("movie-no-tracker")).toBe(false);
  });

  it("only reports a new episode when the last seen episode differs from the latest known episode", () => {
    syncLatestEpisode("movie-2", "Tập 8");
    expect(hasTrackedNewEpisode("movie-2")).toBe(false);

    markEpisodeAsSeen("movie-2", "Tập 8");
    expect(hasTrackedNewEpisode("movie-2")).toBe(false);

    syncLatestEpisode("movie-2", "Tập 9");
    expect(hasTrackedNewEpisode("movie-2")).toBe(true);
  });
});
