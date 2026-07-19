import { describe, expect, it } from "vitest";
import { isAndroidDesignSystemRoute } from "./android-design-scope";

describe("isAndroidDesignSystemRoute", () => {
  it.each(["/", "/tim-kiem", "/phim/one-piece", "/tai-khoan", "/cai-dat"])(
    "includes the Android design surface %s",
    (pathname) => {
      expect(isAndroidDesignSystemRoute(pathname)).toBe(true);
    }
  );

  it.each(["/player", "/danh-sach/phim-bo", "/admin"])(
    "keeps the out-of-scope route %s unchanged",
    (pathname) => {
      expect(isAndroidDesignSystemRoute(pathname)).toBe(false);
    }
  );
});
