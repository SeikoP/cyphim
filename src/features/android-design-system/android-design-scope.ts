const ANDROID_DESIGN_SYSTEM_ROUTES = new Set([
  "/",
  "/tim-kiem",
  "/tai-khoan",
  "/cai-dat",
]);

export function isAndroidDesignSystemRoute(pathname: string): boolean {
  return ANDROID_DESIGN_SYSTEM_ROUTES.has(pathname) || pathname.startsWith("/phim/");
}
