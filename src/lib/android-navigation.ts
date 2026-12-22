import { useEffect } from "react";
import type { Location, NavigateFunction, To } from "react-router-dom";
import { closeTopOverlay } from "./overlay-stack";

export type AndroidNavigationOriginKind =
  | "home"
  | "search"
  | "catalog"
  | "detail"
  | "downloads"
  | "account"
  | "keyword"
  | "category"
  | "ranking"
  | "history"
  | "watchlist"
  | "settings"
  | "auth";

export interface AndroidNavigationOrigin {
  kind: AndroidNavigationOriginKind;
  href: string;
  movieSlug?: string;
}

type AndroidLocationState = {
  androidOrigin?: AndroidNavigationOrigin;
};

declare global {
  interface Window {
    __CP_HANDLE_ANDROID_BACK__?: (() => boolean) | undefined;
  }
}

const ORIGIN_KIND_PARAM = "originKind";
const ORIGIN_HREF_PARAM = "originHref";
const ORIGIN_MOVIE_SLUG_PARAM = "originMovieSlug";

export function getLocationHref(location: Pick<Location, "pathname" | "search" | "hash">): string {
  return `${location.pathname}${location.search}${location.hash}`;
}

export function inferAndroidOriginKind(pathname: string): AndroidNavigationOriginKind {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/tim-kiem")) return "search";
  if (pathname.startsWith("/danh-sach-xem")) return "watchlist";
  if (pathname.startsWith("/danh-sach")) return "catalog";
  if (pathname.startsWith("/phim/")) return "detail";
  if (pathname.startsWith("/tai-xuong")) return "downloads";
  if (pathname.startsWith("/tai-khoan")) return "account";
  if (pathname.startsWith("/tu-khoa/")) return "keyword";
  if (pathname.startsWith("/the-loai/") || pathname.startsWith("/quoc-gia/")) return "category";
  if (pathname.startsWith("/xep-hang")) return "ranking";
  if (pathname.startsWith("/lich-su")) return "history";
  if (pathname.startsWith("/cai-dat")) return "settings";
  return "auth";
}

export function createAndroidNavigationOrigin(
  kind: AndroidNavigationOriginKind,
  href: string,
  movieSlug?: string
): AndroidNavigationOrigin {
  return {
    kind,
    href,
    ...(movieSlug ? { movieSlug } : {}),
  };
}

export function resolveAndroidOriginFromLocationState(state: unknown): AndroidNavigationOrigin | null {
  const candidate = state as AndroidLocationState | null | undefined;
  if (!candidate?.androidOrigin?.href) return null;
  return candidate.androidOrigin;
}

export function appendAndroidOriginToSearchParams(
  params: URLSearchParams,
  origin?: AndroidNavigationOrigin | null
): URLSearchParams {
  if (!origin?.href) return params;
  params.set(ORIGIN_KIND_PARAM, origin.kind);
  params.set(ORIGIN_HREF_PARAM, origin.href);
  if (origin.movieSlug) {
    params.set(ORIGIN_MOVIE_SLUG_PARAM, origin.movieSlug);
  }
  return params;
}

export function readAndroidOriginFromSearchParams(
  params: URLSearchParams
): AndroidNavigationOrigin | null {
  const href = params.get(ORIGIN_HREF_PARAM) || "";
  const kind = params.get(ORIGIN_KIND_PARAM) as AndroidNavigationOriginKind | null;
  if (!href || !kind) return null;
  const movieSlug = params.get(ORIGIN_MOVIE_SLUG_PARAM) || "";
  return {
    kind,
    href,
    ...(movieSlug ? { movieSlug } : {}),
  };
}

export function hasBrowserHistoryEntry(): boolean {
  if (typeof window === "undefined") return false;
  const history = window.history;
  if (!history) return false;
  const historyState = history.state as { idx?: unknown } | null;
  if (typeof historyState?.idx === "number") {
    return historyState.idx > 0;
  }
  return history.length > 1;
}

function toHref(value: To): string {
  if (typeof value === "string") return value;
  return `${value.pathname ?? ""}${value.search ?? ""}${value.hash ?? ""}`;
}

export function navigateBackWithFallback(
  navigate: NavigateFunction,
  fallbackTo: To,
  options?: {
    replace?: boolean;
    currentHref?: string;
    returnUnhandledWhenFallbackMatchesCurrent?: boolean;
  }
): boolean {
  if (hasBrowserHistoryEntry()) {
    navigate(-1);
    return true;
  }
  if (options?.returnUnhandledWhenFallbackMatchesCurrent && options.currentHref === toHref(fallbackTo)) {
    return false;
  }
  navigate(fallbackTo, { replace: options?.replace ?? true });
  return true;
}

export function useAndroidBackHandler(enabled: boolean, handler: () => boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const previousHandler = window.__CP_HANDLE_ANDROID_BACK__;
    const handleBack = () => closeTopOverlay() || handler();
    window.__CP_HANDLE_ANDROID_BACK__ = handleBack;
    return () => {
      if (window.__CP_HANDLE_ANDROID_BACK__ === handleBack) {
        window.__CP_HANDLE_ANDROID_BACK__ = previousHandler;
      }
    };
  }, [enabled, handler]);
}
