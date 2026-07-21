import { describe, expect, it } from "vitest";
import { isAndroidDesignSystemRoute } from "./android-design-scope";

describe("isAndroidDesignSystemRoute", () => {
  it.each([
    "/",
    "/tim-kiem",
    "/phim/one-piece",
    "/tai-khoan",
    "/cai-dat",
    "/lich-su",
    "/danh-sach-xem",
    "/tai-xuong",
    "/auth",
    "/danh-sach/phim-moi-cap-nhat",
    "/the-loai/hanh-dong",
    "/quoc-gia/han-quoc",
    "/tu-khoa/sieu-nang-luc",
    "/xep-hang",
  ])(
    "includes the Android design surface %s",
    (pathname) => {
      expect(isAndroidDesignSystemRoute(pathname)).toBe(true);
    }
  );

  it.each(["/player", "/admin"])(
    "keeps the out-of-scope route %s unchanged",
    (pathname) => {
      expect(isAndroidDesignSystemRoute(pathname)).toBe(false);
    }
  );
});
