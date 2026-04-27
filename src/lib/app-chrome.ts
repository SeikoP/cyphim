import { matchPath } from "react-router-dom";

export type AppChromeVariant = "desktop" | "android";
export type AndroidNavDestination = "home" | "browse" | "search" | "library";
export type MobileFilterSheetState = "closed" | "type" | "filters" | "sort";

export interface AppChromeRouteState {
  hideHeader: boolean;
  showBottomNav: boolean;
  showAndroidStickySearch: boolean;
  activeAndroidNav: AndroidNavDestination | null;
}

export function getAppChromeRouteState(pathname: string): AppChromeRouteState {
  const isPlayerRoute = Boolean(matchPath("/player", pathname));
  const isBrowseRoute = Boolean(
    matchPath("/danh-sach/:slug", pathname) ||
      matchPath("/the-loai/:slug", pathname) ||
      matchPath("/quoc-gia/:slug", pathname) ||
      matchPath("/xep-hang", pathname)
  );
  const isSearchRoute = Boolean(
    matchPath("/tim-kiem", pathname) || matchPath("/tu-khoa/:keyword", pathname)
  );
  const isLibraryRoute = Boolean(
    matchPath("/danh-sach-xem", pathname) ||
      matchPath("/lich-su", pathname) ||
      matchPath("/tai-xuong", pathname) ||
      matchPath("/tai-khoan", pathname)
  );
  const isHomeRoute = Boolean(matchPath("/", pathname));

  return {
    hideHeader: isPlayerRoute,
    showBottomNav: !isPlayerRoute,
    showAndroidStickySearch: isHomeRoute || isBrowseRoute,
    activeAndroidNav: isHomeRoute
      ? "home"
      : isBrowseRoute
        ? "browse"
        : isSearchRoute
          ? "search"
          : isLibraryRoute
            ? "library"
            : null,
  };
}
