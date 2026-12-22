import { describe, expect, it } from "vitest";
import { getAppChromeRouteState } from "./app-chrome";

describe("app chrome route state", () => {
  it("keeps the player route chrome hidden except for the desktop titlebar", () => {
    expect(getAppChromeRouteState("/player")).toEqual({
      hideHeader: true,
      showDesktopTitlebar: true,
      showBottomNav: false,
      showAndroidStickySearch: false,
      activeAndroidNav: null,
    });
  });

  it("hides the consumer shell for the admin command route but keeps the window controls", () => {
    expect(getAppChromeRouteState("/admin")).toEqual({
      hideHeader: true,
      showDesktopTitlebar: true,
      showBottomNav: false,
      showAndroidStickySearch: false,
      activeAndroidNav: null,
    });
    expect(getAppChromeRouteState("/admin/reports").hideHeader).toBe(true);
    expect(getAppChromeRouteState("/admin/reports").showBottomNav).toBe(false);
  });

  it("keeps sticky search off for the simplified android shell", () => {
    expect(getAppChromeRouteState("/").showAndroidStickySearch).toBe(false);
    expect(getAppChromeRouteState("/danh-sach/phim-moi-cap-nhat").showAndroidStickySearch).toBe(false);
    expect(getAppChromeRouteState("/tim-kiem").showAndroidStickySearch).toBe(false);
  });

  it("maps major routes to the correct android bottom nav destination", () => {
    expect(getAppChromeRouteState("/").activeAndroidNav).toBe("home");
    expect(getAppChromeRouteState("/tim-kiem").activeAndroidNav).toBe("discover");
    expect(getAppChromeRouteState("/danh-sach/phim-moi-cap-nhat").activeAndroidNav).toBe("discover");
    expect(getAppChromeRouteState("/the-loai/hanh-dong").activeAndroidNav).toBe("discover");
    expect(getAppChromeRouteState("/quoc-gia/han-quoc").activeAndroidNav).toBe("discover");
    expect(getAppChromeRouteState("/tu-khoa/one-piece").activeAndroidNav).toBe("discover");
    expect(getAppChromeRouteState("/xep-hang").activeAndroidNav).toBe("discover");
    expect(getAppChromeRouteState("/tai-xuong").activeAndroidNav).toBe("downloads");
    expect(getAppChromeRouteState("/danh-sach-xem").activeAndroidNav).toBeNull();
    expect(getAppChromeRouteState("/tai-khoan").activeAndroidNav).toBe("profile");
    expect(getAppChromeRouteState("/auth").activeAndroidNav).toBeNull();
  });
});
