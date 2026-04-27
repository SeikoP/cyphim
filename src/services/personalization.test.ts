import { describe, expect, it } from "vitest";
import { buildCatalogBrowseHref, getHomePreviewLimit, pickHomeSpotlightSource } from "./personalization";

describe("personalization helpers", () => {
  it("prefers continue spotlight by default and falls back to favorites", () => {
    expect(pickHomeSpotlightSource("continue", 2, 1)).toBe("continue");
    expect(pickHomeSpotlightSource("continue", 0, 1)).toBe("favorites");
  });

  it("prefers favorites spotlight and falls back to continue", () => {
    expect(pickHomeSpotlightSource("favorites", 2, 1)).toBe("favorites");
    expect(pickHomeSpotlightSource("favorites", 2, 0)).toBe("continue");
  });

  it("changes preview density by profile", () => {
    expect(getHomePreviewLimit(false, "compact")).toBe(4);
    expect(getHomePreviewLimit(false, "comfortable")).toBe(6);
    expect(getHomePreviewLimit(true, "compact")).toBe(3);
    expect(getHomePreviewLimit(true, "comfortable")).toBe(4);
  });

  it("builds a default catalog href from stored preferences", () => {
    expect(buildCatalogBrowseHref({
      listType: "phim-bo",
      sortField: "_id",
      sortType: "desc",
      country: "trung-quoc",
      category: "co-trang",
    })).toBe("/danh-sach/phim-bo?sort_field=_id&sort_type=desc&country=trung-quoc&category=co-trang");
  });
});
