import { describe, expect, it } from "vitest";
import { filterAndroidDiscoverySearchResults } from "./android-discovery-search";

const defaultFilters = {
  listType: "phim-moi-cap-nhat" as const,
  sortField: "modified.time" as const,
  sortType: "desc" as const,
  year: "",
  category: "",
  country: "",
  page: 1,
  ignoreBrowseFilters: true,
};

describe("filterAndroidDiscoverySearchResults", () => {
  it("keeps only movies whose normalized actor metadata exactly matches the actor filter", () => {
    const result = filterAndroidDiscoverySearchResults(
      [
        { slug: "exact-actor", name: "Exact actor", actor: ["Nguyễn Văn A"] },
        { slug: "exact-cast", name: "Exact cast", casts: "  NGUYỄN   VĂN A " },
        { slug: "near-match", name: "Near match", actor: ["Nguyễn Văn An"] },
        { slug: "unrelated", name: "Unrelated", actor: ["Trần B"] },
      ],
      { ...defaultFilters, actor: "nguyễn văn a" }
    );

    expect(result.items.map((movie) => movie.slug)).toEqual(["exact-actor", "exact-cast"]);
  });

  it("uses provider movie types before legacy discovery heuristics", () => {
    const animated = filterAndroidDiscoverySearchResults(
      [{ slug: "animated", name: "Animated", type: "hoathinh", category: [] }],
      { ...defaultFilters, ignoreBrowseFilters: false, listType: "hoat-hinh" }
    );
    const single = filterAndroidDiscoverySearchResults(
      [{ slug: "single", name: "Single", type: "single", episode_current: "Tập 1" }],
      { ...defaultFilters, ignoreBrowseFilters: false, listType: "phim-le" }
    );

    expect(animated.items.map((movie) => movie.slug)).toEqual(["animated"]);
    expect(single.items.map((movie) => movie.slug)).toEqual(["single"]);
  });
});
