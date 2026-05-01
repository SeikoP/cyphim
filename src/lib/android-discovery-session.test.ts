import { describe, expect, it } from "vitest";
import {
  DEFAULT_ANDROID_DISCOVERY_SESSION,
  clearUnlockedAndroidDiscoverySession,
  hydrateAndroidDiscoverySession,
  patchAndroidDiscoverySession,
  resetAndroidDiscoverySession,
} from "./android-discovery-session";

describe("android discovery session", () => {
  it("preserves unrelated filters when patching one field", () => {
    const next = patchAndroidDiscoverySession(
      {
        ...DEFAULT_ANDROID_DISCOVERY_SESSION,
        keyword: "one piece",
        year: "2025",
        category: "hanh-dong",
        country: "han-quoc",
      },
      { sortField: "year", sortType: "asc" }
    );

    expect(next.keyword).toBe("one piece");
    expect(next.year).toBe("2025");
    expect(next.category).toBe("hanh-dong");
    expect(next.country).toBe("han-quoc");
    expect(next.sortField).toBe("year");
    expect(next.sortType).toBe("asc");
  });

  it("hydrates locked filters without clearing user-applied unlocked fields", () => {
    const next = hydrateAndroidDiscoverySession(
      {
        ...DEFAULT_ANDROID_DISCOVERY_SESSION,
        keyword: "detective conan",
        year: "2024",
        country: "nhat-ban",
      },
      {
        sourceKind: "category",
        category: "hoat-hinh",
        lockedCategory: "hoat-hinh",
      }
    );

    expect(next.keyword).toBe("detective conan");
    expect(next.year).toBe("2024");
    expect(next.country).toBe("nhat-ban");
    expect(next.category).toBe("hoat-hinh");
    expect(next.lockedCategory).toBe("hoat-hinh");
  });

  it("clears only unlocked filters", () => {
    const next = clearUnlockedAndroidDiscoverySession({
      ...DEFAULT_ANDROID_DISCOVERY_SESSION,
      keyword: "one piece",
      category: "phieu-luu",
      country: "nhat-ban",
      lockedCategory: "phieu-luu",
      year: "2023",
      searchType: "phim-bo",
    });

    expect(next.keyword).toBe("");
    expect(next.year).toBe("");
    expect(next.searchType).toBe("tat-ca");
    expect(next.category).toBe("phieu-luu");
    expect(next.country).toBe("");
  });

  it("preserves ranking filters across reset", () => {
    const next = resetAndroidDiscoverySession({
      ...DEFAULT_ANDROID_DISCOVERY_SESSION,
      rankingMediaType: "movie",
      rankingRegion: "KR",
      rankingYear: 2026,
      rankingTimeWindow: "day",
      rankingSortBy: "vote_average.desc",
      rankingGenreId: "action",
      rankingRating: 8,
      rankingVoteCount: 500,
    });

    expect(next.rankingMediaType).toBe("movie");
    expect(next.rankingRegion).toBe("KR");
    expect(next.rankingYear).toBe(2026);
    expect(next.rankingTimeWindow).toBe("day");
    expect(next.rankingSortBy).toBe("vote_average.desc");
    expect(next.rankingGenreId).toBe("action");
    expect(next.rankingRating).toBe(8);
    expect(next.rankingVoteCount).toBe(500);
  });
});
