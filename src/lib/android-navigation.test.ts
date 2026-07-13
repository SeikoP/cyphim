import { describe, expect, it, vi } from "vitest";
import {
  appendAndroidOriginToSearchParams,
  createAndroidNavigationOrigin,
  inferAndroidOriginKind,
  navigateBackWithFallback,
  readAndroidOriginFromSearchParams,
} from "./android-navigation";

describe("android navigation helpers", () => {
  it("maps common routes to Android origin kinds", () => {
    expect(inferAndroidOriginKind("/")).toBe("home");
    expect(inferAndroidOriginKind("/tim-kiem")).toBe("search");
    expect(inferAndroidOriginKind("/danh-sach/phim-moi-cap-nhat")).toBe("catalog");
    expect(inferAndroidOriginKind("/danh-sach-xem")).toBe("watchlist");
    expect(inferAndroidOriginKind("/phim/one-piece")).toBe("detail");
  });

  it("returns unhandled when root Android back fallback matches the current route", () => {
    const navigate = vi.fn();

    const handled = navigateBackWithFallback(navigate, "/xep-hang", {
      currentHref: "/xep-hang",
      returnUnhandledWhenFallbackMatchesCurrent: true,
    });

    expect(handled).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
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
