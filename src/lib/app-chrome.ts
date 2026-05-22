import { matchPath } from "react-router-dom";

export type AppChromeVariant = "desktop" | "android";
export type AndroidNavDestination = "home" | "discover" | "downloads" | "account";
export type MobileFilterSheetState = "closed" | "type" | "filters" | "sort";

export interface AppChromeRouteState {
  hideHeader: boolean;
  showDesktopTitlebar: boolean;
  showBottomNav: boolean;
  showAndroidStickySearch: boolean;
  activeAndroidNav: AndroidNavDestination | null;
}

export function getAppChromeRouteState(pathname: string): AppChromeRouteState {
  const isPlayerRoute = Boolean(matchPath("/player", pathname));
  const isAdminRoute = Boolean(matchPath("/admin/*", pathname));
  const isBrowseRoute = Boolean(
    matchPath("/danh-sach/:slug", pathname) ||
      matchPath("/the-loai/:slug", pathname) ||
      matchPath("/quoc-gia/:slug", pathname) ||
      matchPath("/xep-hang", pathname)
  );
  const isSearchRoute = Boolean(
    matchPath("/tim-kiem", pathname) || matchPath("/tu-khoa/:keyword", pathname)
  );
  const isDownloadsRoute = Boolean(matchPath("/tai-xuong", pathname));
  const isAccountRoute = Boolean(
    matchPath("/tai-khoan", pathname) ||
      matchPath("/auth", pathname)
  );
  const isHomeRoute = Boolean(matchPath("/", pathname));

  return {
    hideHeader: isPlayerRoute || isAdminRoute,
    showDesktopTitlebar: isPlayerRoute,
    showBottomNav: !isPlayerRoute && !isAdminRoute,
    showAndroidStickySearch: false,
    activeAndroidNav: isHomeRoute
      ? "home"
      : isSearchRoute || isBrowseRoute
        ? "discover"
        : isDownloadsRoute
          ? "downloads"
          : isAccountRoute
            ? "account"
            : null,
  };
}
