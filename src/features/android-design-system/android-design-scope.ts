const ANDROID_DESIGN_SYSTEM_ROUTES = new Set([
  "/",
  "/tim-kiem",
  "/tai-khoan",
  "/cai-dat",
  "/lich-su",
  "/danh-sach-xem",
  "/tai-xuong",
  "/auth",
  "/xep-hang",
]);

const ANDROID_DISCOVERY_ROUTE_PREFIXES = [
  "/danh-sach/",
  "/the-loai/",
  "/quoc-gia/",
  "/tu-khoa/",
];

export function isAndroidDesignSystemRoute(pathname: string): boolean {
  return (
    ANDROID_DESIGN_SYSTEM_ROUTES.has(pathname) ||
    pathname.startsWith("/phim/") ||
    ANDROID_DISCOVERY_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}
