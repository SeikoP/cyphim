import { describe, expect, it } from "vitest";
import { normalizeEpisodeKey, resolveSeasonEpisodeKey } from "./episode-identity";

describe("episode identity", () => {
  it("normalizes common episode labels", () => {
    expect(normalizeEpisodeKey("Tập 01", "tap-01")).toBe("tap-1");
  });

  it("namespaces the same episode number by season", () => {
    expect(resolveSeasonEpisodeKey("Tập 1", "tap-1", 1)).toBe("season-1:tap-1");
    expect(resolveSeasonEpisodeKey("Tập 1", "tap-1", 2)).toBe("season-2:tap-1");
  });

  it("keeps the legacy key when no season is known", () => {
    expect(resolveSeasonEpisodeKey("Tập 1", "tap-1")).toBe("tap-1");
  });
});
