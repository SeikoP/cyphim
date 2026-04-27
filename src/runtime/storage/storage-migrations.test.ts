import { beforeEach, describe, expect, it } from "vitest";
import { getScopedStorageKeyForUser, setActiveStorageUserId } from "./user-scope";
import { runStorageMigrations } from "./storage-migrations";

const LEGACY_EPISODE_TRACKER_KEY = "cyphim_episode_tracker_v1";

describe("storage migrations", () => {
  beforeEach(() => {
    localStorage.clear();
    setActiveStorageUserId(null);
  });

  it("moves the legacy episode tracker store into the guest scoped key", () => {
    const legacyPayload = JSON.stringify({
      "movie-1": {
        movieSlug: "movie-1",
        lastKnownEpisode: "Tập 12",
        lastSeenEpisode: "Tập 11",
        updatedAt: 123,
        hasNewEpisode: true,
      },
    });

    setActiveStorageUserId("user-42");
    localStorage.setItem(LEGACY_EPISODE_TRACKER_KEY, legacyPayload);

    runStorageMigrations();

    expect(localStorage.getItem(LEGACY_EPISODE_TRACKER_KEY)).toBeNull();
    expect(localStorage.getItem(getScopedStorageKeyForUser(LEGACY_EPISODE_TRACKER_KEY, null))).toBe(legacyPayload);
    expect(localStorage.getItem(getScopedStorageKeyForUser(LEGACY_EPISODE_TRACKER_KEY, "user-42"))).toBeNull();
  });
});
