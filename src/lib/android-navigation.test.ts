import { describe, expect, it } from "vitest";
import {
  appendAndroidOriginToSearchParams,
  createAndroidNavigationOrigin,
  inferAndroidOriginKind,
  readAndroidOriginFromSearchParams,
} from "./android-navigation";

describe("android navigation helpers", () => {
  it("maps common routes to Android origin kinds", () => {
    expect(inferAndroidOriginKind("/")).toBe("home");
    expect(inferAndroidOriginKind("/tim-kiem")).toBe("search");
    expect(inferAndroidOriginKind("/danh-sach/phim-moi-cap-nhat")).toBe("catalog");
    expect(inferAndroidOriginKind("/phim/one-piece")).toBe("detail");
  });

  it("round-trips origin metadata through player search params", () => {
    const params = new URLSearchParams();
    appendAndroidOriginToSearchParams(
      params,
      createAndroidNavigationOrigin("catalog", "/danh-sach/phim-bo?page=2", "phim-a")
    );

    expect(readAndroidOriginFromSearchParams(params)).toEqual({
      kind: "catalog",
      href: "/danh-sach/phim-bo?page=2",
      movieSlug: "phim-a",
    });
  });
});
