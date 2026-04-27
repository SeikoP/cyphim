import { describe, expect, it } from "vitest";
import { getAppChromeRouteState } from "./app-chrome";

describe("app chrome route state", () => {
  it("hides the shell for the player route", () => {
    expect(getAppChromeRouteState("/player")).toEqual({
      hideHeader: true,
      showBottomNav: false,
      showAndroidStickySearch: false,
      activeAndroidNav: null,
    });
  });

  it("enables sticky search on home and browse routes", () => {
    expect(getAppChromeRouteState("/").showAndroidStickySearch).toBe(true);
    expect(getAppChromeRouteState("/danh-sach/phim-moi-cap-nhat").showAndroidStickySearch).toBe(true);
    expect(getAppChromeRouteState("/tim-kiem").showAndroidStickySearch).toBe(false);
  });

  it("maps major routes to the correct android bottom nav destination", () => {
    expect(getAppChromeRouteState("/").activeAndroidNav).toBe("home");
    expect(getAppChromeRouteState("/the-loai/hanh-dong").activeAndroidNav).toBe("browse");
    expect(getAppChromeRouteState("/tim-kiem").activeAndroidNav).toBe("search");
    expect(getAppChromeRouteState("/danh-sach-xem").activeAndroidNav).toBe("library");
  });
});
