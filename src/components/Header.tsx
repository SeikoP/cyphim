import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useSettings } from "../contexts/SettingsContext";
import { getAppChromeRouteState } from "../lib/app-chrome";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getTrackedNewEpisodeEntries, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import {
  closeAppWindow,
  minimizeAppWindow,
  startDraggingAppWindow,
  startResizeDraggingAppWindow,
  toggleMaximizeAppWindow,
  type ResizeDirection,
} from "../runtime/window-controls";
import { decodeUnicode, getPosterUrl } from "../services/api";
import { isCompletedEpisodeStatus } from "../services/movie-status";
import { formatEpisodeLabel } from "../services/text";
import { buildCatalogBrowseHref } from "../services/personalization";
import {
  getAppNotifications,
  markAllAppNotificationsRead,
  markAppNotificationRead,
  markAppNotificationsRead,
  onAppNotificationsUpdated,
  type AppNotificationItem,
} from "../services/app-notifications";
import { getContinueWatching, getFavorites, onLibraryUpdated, type ContinueWatchingItem } from "../services/library";
import { getOfflineDownloads, onOfflineDownloadsUpdated, type OfflineDownloadItem } from "../services/offline-downloads";
import type { Movie } from "../types/movie";

type NotificationFilter = "all" | "episodes" | "downloads" | "system";

interface NotificationFeedItem {
  id: string;
  sourceId?: string;
  sourceIds?: string[];
  category: Exclude<NotificationFilter, "all">;
  isStoredNotification: boolean;
  title: string;
  subtitle: string;
  meta: string;
  timestamp: number;
  posterUrl: string;
  href: string;
  primaryActionHref: string;
  primaryActionLabel: string;
  unread: boolean;
  badgeLabel: string;
  badgeClassName: string;
  accentDotClassName: string;
  displayKind: string;
  groupLabel: string;
  imageAspect: "wide" | "poster";
  isLiveStatus: boolean;
  canMarkRead: boolean;
  groupedCount?: number;
}

interface OverlayPosition {
  top: number;
  left: number;
  width: number;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

function getNotificationTimeGroup(timestamp: number): string {
  const diffMinutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
  if (diffMinutes < 24 * 60) return "Mới nhất";
  if (diffMinutes < 7 * 24 * 60) return "Gần đây";
  return "Cũ hơn";
}

function formatNotificationTime(timestamp: number): string {
  if (!timestamp) return "Vừa xong";

  const diffMinutes = Math.max(0, Math.round((Date.now() - timestamp) / 60000));
  if (diffMinutes < 1) return "Vừa xong";
  if (diffMinutes < 60) return `${diffMinutes} phút trước`;
  if (diffMinutes < 24 * 60) return `${Math.floor(diffMinutes / 60)} giờ trước`;
  return new Date(timestamp).toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });
}

function formatNotificationCountLabel(count: number, singular: string, plural: string): string {
  return count <= 1 ? singular : `${count} ${plural}`;
}

function formatSlugFallback(value: string): string {
  const decoded = decodeUnicode(value || "").trim();
  if (!decoded) return "Phim đang theo dõi";

  return decoded
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function joinNotificationParts(parts: Array<string | null | undefined>, separator: string): string {
  return parts.map((part) => (part || "").trim()).filter(Boolean).join(separator);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tagName = target.tagName.toLowerCase();
  return tagName === "input" || tagName === "textarea" || tagName === "select";
}

export function Header() {
  useEpisodeTrackerSnapshot();
  const { user, signOut } = useAuth();
  const { settings } = useSettings();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const isDesktopRuntime = runtimeStatus?.config.device === "desktop";
  const isAndroidGuest = runtimeStatus?.config.device === "android" && !user;
  const isAdminUser = user?.app_metadata?.role === "admin";
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState<NotificationFilter>("all");
  const [notifications, setNotifications] = useState<AppNotificationItem[]>(getAppNotifications());
  const [downloads, setDownloads] = useState<OfflineDownloadItem[]>(getOfflineDownloads());
  const [continueCount, setContinueCount] = useState(getContinueWatching().length);
  const [favoriteCount, setFavoriteCount] = useState(getFavorites().length);
  const [continueItems, setContinueItems] = useState<ContinueWatchingItem[]>(getContinueWatching());
  const [favoriteItems, setFavoriteItems] = useState<Movie[]>(getFavorites());
  const [notificationOverlayPosition, setNotificationOverlayPosition] = useState<OverlayPosition>({
    top: 72,
    left: 16,
    width: 620,
  });
  const desktopNotificationButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileNotificationButtonRef = useRef<HTMLButtonElement | null>(null);
  const desktopNotificationPanelRef = useRef<HTMLDivElement | null>(null);
  const mobileNotificationPanelRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const routeChrome = getAppChromeRouteState(location.pathname);

  useEffect(() => {
    setMobileNavOpen(false);
    setAccountOpen(false);
    setNotificationsOpen(false);
    setShortcutsOpen(false);
  }, [location.pathname, location.search]);

  const closeNotifications = useCallback(() => {
    setNotificationsOpen(false);
  }, []);

  const openSearch = useCallback(() => {
    setMobileNavOpen(false);
    setAccountOpen(false);
    setNotificationsOpen(false);
    setShortcutsOpen(false);
    navigate("/tim-kiem");
  }, [navigate]);

  const handleMinimizeWindow = useCallback(() => {
    void minimizeAppWindow();
  }, []);

  const handleToggleMaximizeWindow = useCallback(() => {
    void toggleMaximizeAppWindow();
  }, []);

  const handleCloseWindow = useCallback(() => {
    void closeAppWindow();
  }, []);

  const handleTitlebarPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!isDesktopRuntime || event.button !== 0 || event.detail > 1) return;
    const target = event.target as HTMLElement;
    if (target.closest("a,button,input,select,textarea,[role='button']")) return;
    void startDraggingAppWindow();
  }, [isDesktopRuntime]);

  const handleTitlebarDoubleClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!isDesktopRuntime || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("a,button,input,select,textarea,[role='button']")) return;
    void toggleMaximizeAppWindow();
  }, [isDesktopRuntime]);

  const startResizeDrag = useCallback((direction: ResizeDirection) => (event: PointerEvent<HTMLSpanElement>) => {
    if (!isDesktopRuntime || event.button !== 0) return;
    event.preventDefault();
    void startResizeDraggingAppWindow(direction);
  }, [isDesktopRuntime]);

  const navigateDesktopRoute = useCallback((path: string) => {
    setMobileNavOpen(false);
    setAccountOpen(false);
    setNotificationsOpen(false);
    setShortcutsOpen(false);
    navigate(path);
  }, [navigate]);

  useEffect(() => {
    const sync = () => {
      setNotifications(getAppNotifications());
      setDownloads(getOfflineDownloads());
    };
    sync();
    const unsubs = [onAppNotificationsUpdated(sync), onOfflineDownloadsUpdated(sync)];
    return () => {
      unsubs.forEach((unsubscribe) => unsubscribe());
    };
  }, []);

  useEffect(() => {
    const syncLibrary = () => {
      const nextContinueItems = getContinueWatching();
      const nextFavoriteItems = getFavorites();
      setContinueItems(nextContinueItems);
      setFavoriteItems(nextFavoriteItems);
      setContinueCount(nextContinueItems.length);
      setFavoriteCount(nextFavoriteItems.length);
    };
    syncLibrary();
    return onLibraryUpdated(syncLibrary);
  }, []);

  const resolveMovieLabel = useCallback((movieSlug: string): string => {
    const continueMatch = continueItems.find((item) => item.movieSlug === movieSlug)?.movieName;
    if (continueMatch) return decodeUnicode(continueMatch);
    const favoriteMatch = favoriteItems.find((movie) => movie.slug === movieSlug)?.name;
    if (favoriteMatch) return decodeUnicode(favoriteMatch);
    return formatSlugFallback(movieSlug);
  }, [continueItems, favoriteItems]);

  const resolveMoviePoster = useCallback((movieSlug?: string, preferredPoster = ""): string => {
    if (preferredPoster) return preferredPoster;
    if (!movieSlug) return "";

    const continueMatch = continueItems.find((item) => item.movieSlug === movieSlug)?.posterUrl;
    if (continueMatch) return continueMatch;

    const favoriteMatch = favoriteItems.find((movie) => movie.slug === movieSlug);
    return favoriteMatch ? getPosterUrl(favoriteMatch) : "";
  }, [continueItems, favoriteItems]);

  const activeDownloads = useMemo(() => downloads.filter((item) => item.status === "downloading"), [downloads]);
  const visibleNotifications = useMemo(
    () => (isAndroidGuest ? notifications.filter((item) => item.type === "download") : notifications),
    [isAndroidGuest, notifications]
  );
  const favoriteSlugSet = useMemo(
    () => new Set(favoriteItems.map((movie) => movie.slug).filter(Boolean)),
    [favoriteItems]
  );
  const completedFavoriteSlugSet = useMemo(
    () =>
      new Set(
        favoriteItems
          .filter((movie) => isCompletedEpisodeStatus(movie.current_episode || movie.episode_current || ""))
          .map((movie) => movie.slug)
          .filter(Boolean)
      ),
    [favoriteItems]
  );
  const eligibleVisibleNotifications = useMemo(
    () =>
      visibleNotifications.filter(
        (item) =>
          item.type !== "episode" ||
          (
            item.movieSlug &&
            favoriteSlugSet.has(item.movieSlug) &&
            !completedFavoriteSlugSet.has(item.movieSlug)
          )
      ),
    [completedFavoriteSlugSet, favoriteSlugSet, visibleNotifications]
  );
  const unreadCount = useMemo(
    () => eligibleVisibleNotifications.filter((item) => !item.read).length,
    [eligibleVisibleNotifications]
  );
  const favoriteEpisodeEntries = getTrackedNewEpisodeEntries().filter(
    (entry) => favoriteSlugSet.has(entry.movieSlug) && !completedFavoriteSlugSet.has(entry.movieSlug)
  );
  const newEpisodeEntries = favoriteEpisodeEntries.slice(0, 4);
  const newEpisodeCount = favoriteEpisodeEntries.length;
  const totalNotificationCount = unreadCount + activeDownloads.length + newEpisodeCount;

  const notificationFeedItems = useMemo(() => {
    const episodeNotificationMovieSlugs = new Set(
      eligibleVisibleNotifications
        .filter((item) => item.type === "episode" && item.movieSlug)
        .map((item) => item.movieSlug as string)
    );

    const trackerItems: NotificationFeedItem[] = newEpisodeEntries.map((entry) => ({
      id: `tracker-${entry.movieSlug}`,
      category: "episodes" as const,
      isStoredNotification: false,
      title: resolveMovieLabel(entry.movieSlug),
      subtitle: `${formatEpisodeLabel(entry.lastKnownEpisode)} vừa xuất hiện trong phim bạn đang theo dõi.`,
      meta: "Theo dõi phim bộ",
      timestamp: entry.updatedAt,
      posterUrl: resolveMoviePoster(entry.movieSlug),
      href: `/phim/${encodeURIComponent(entry.movieSlug)}`,
      primaryActionHref: `/phim/${encodeURIComponent(entry.movieSlug)}`,
      primaryActionLabel: "Xem ngay",
      unread: true,
      badgeLabel: "Tập mới",
      badgeClassName: "border-emerald-500/30 bg-emerald-500/10 text-emerald-100",
      accentDotClassName: "bg-emerald-400",
      displayKind: "Tập mới",
      groupLabel: getNotificationTimeGroup(entry.updatedAt),
      imageAspect: "wide" as const,
      isLiveStatus: true,
      canMarkRead: false,
    })).filter((item, index) => !episodeNotificationMovieSlugs.has(newEpisodeEntries[index]?.movieSlug || ""));

    const downloadItems: NotificationFeedItem[] = activeDownloads.slice(0, 4).map((item) => ({
      id: `download-${item.id}`,
      category: "downloads" as const,
      isStoredNotification: false,
      title: decodeUnicode(item.movieName),
      subtitle: `${formatEpisodeLabel(item.episodeName)} • ${item.progressLabel}`,
      meta: "Tải xuống",
      timestamp: item.updatedAt,
      posterUrl: resolveMoviePoster(item.movieSlug, item.posterUrl),
      href: "/tai-xuong",
      primaryActionHref: "/tai-xuong",
      primaryActionLabel: "Mở tải xuống",
      unread: false,
      badgeLabel: "Đang tải",
      badgeClassName: "border-amber-500/30 bg-amber-500/10 text-amber-100",
      accentDotClassName: "bg-amber-400",
      displayKind: "Tải xuống",
      groupLabel: getNotificationTimeGroup(item.updatedAt),
      imageAspect: "wide" as const,
      isLiveStatus: true,
      canMarkRead: false,
    }));

    const rawAppItems: NotificationFeedItem[] = eligibleVisibleNotifications
      .map((item) => {
      const category: NotificationFeedItem["category"] =
        item.type === "episode" ? "episodes" : item.type === "download" ? "downloads" : "system";
      const fallbackMovieTitle = item.movieSlug ? resolveMovieLabel(item.movieSlug) : "";
      const itemTitle = decodeUnicode(
        item.movieName ||
        (category === "episodes" ? fallbackMovieTitle : "") ||
        item.title ||
        fallbackMovieTitle
      );
      const episodeLabel = formatEpisodeLabel(item.episodeName || "");
      const itemSubtitle =
        category === "episodes"
          ? joinNotificationParts([episodeLabel, item.message], " • ")
          : item.message.trim();

      return {
        id: `app-${item.id}`,
        sourceId: item.id,
        category,
        isStoredNotification: true,
        title: itemTitle,
        subtitle: itemSubtitle,
        meta: item.contextLabel || (item.read ? "Đã lưu" : "Chưa đọc"),
        timestamp: item.createdAt,
        posterUrl: resolveMoviePoster(item.movieSlug, item.posterUrl),
        href: item.actionHref || (item.movieSlug ? `/phim/${encodeURIComponent(item.movieSlug)}` : "/cai-dat"),
        primaryActionHref: item.actionHref || (item.movieSlug ? `/phim/${encodeURIComponent(item.movieSlug)}` : "/cai-dat"),
        primaryActionLabel: category === "downloads" ? "Mở tải xuống" : item.movieSlug ? "Xem ngay" : "Xem chi tiết",
        unread: !item.read,
        badgeLabel: category === "episodes" ? "Thông báo tập" : category === "downloads" ? "Tải xuống" : "Hệ thống",
        badgeClassName: item.read
          ? "border-white/10 bg-white/[0.05] text-slate-200"
          : category === "episodes"
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
            : category === "downloads"
              ? "border-amber-500/30 bg-amber-500/10 text-amber-100"
              : "border-sky-500/30 bg-sky-500/10 text-sky-100",
        accentDotClassName: category === "episodes" ? "bg-emerald-400" : category === "downloads" ? "bg-amber-400" : "bg-sky-400",
        displayKind: category === "episodes" ? "Thông báo tập" : category === "downloads" ? "Tải xuống" : "Thông báo",
        groupLabel: getNotificationTimeGroup(item.createdAt),
        imageAspect: category === "episodes" ? ("wide" as const) : ("poster" as const),
        isLiveStatus: false,
        canMarkRead: !item.read,
      };
    });

    const groupedAppItems = new Map<string, NotificationFeedItem>();
    for (const item of rawAppItems) {
      const shouldGroup = item.category === "episodes" && item.title && item.href.startsWith("/phim/");
      if (!shouldGroup) {
        groupedAppItems.set(`${item.id}`, item);
        continue;
      }

      const groupKey = `${item.category}__${item.title}__${item.href}`;
      const existing = groupedAppItems.get(groupKey);
      if (!existing) {
        groupedAppItems.set(groupKey, {
          ...item,
          sourceIds: item.sourceId ? [item.sourceId] : [],
          groupedCount: 1,
        });
        continue;
      }

      const nextCount = (existing.groupedCount ?? 1) + 1;
      const latestSourceIds = [...(existing.sourceIds ?? []), ...(item.sourceId ? [item.sourceId] : [])];
      const nextTimestamp = Math.max(existing.timestamp, item.timestamp);
      const latestItem = item.timestamp >= existing.timestamp ? item : existing;

      groupedAppItems.set(groupKey, {
        ...existing,
        sourceId: latestItem.sourceId,
        sourceIds: latestSourceIds,
        subtitle: `Có ${formatNotificationCountLabel(nextCount, "1 cập nhật tập mới", "cập nhật tập mới")}. Mới nhất: ${latestItem.subtitle}`,
        timestamp: nextTimestamp,
        unread: existing.unread || item.unread,
        canMarkRead: existing.canMarkRead || item.canMarkRead,
        groupedCount: nextCount,
        meta: latestItem.meta,
        groupLabel: getNotificationTimeGroup(nextTimestamp),
      });
    }

    const appItems = Array.from(groupedAppItems.values());
    const merged = [...trackerItems, ...downloadItems, ...appItems].sort((a, b) => b.timestamp - a.timestamp);
    if (notificationFilter === "all") return merged;
    if (notificationFilter === "system") return merged.filter((item) => item.isStoredNotification);
    return merged.filter((item) => item.category === notificationFilter);
  }, [
    activeDownloads,
    eligibleVisibleNotifications,
    newEpisodeEntries,
    notificationFilter,
    resolveMovieLabel,
    resolveMoviePoster,
  ]);
  const defaultCatalogHref = useMemo(() => buildCatalogBrowseHref({
    listType: settings.catalog_default_list_type,
    sortField: settings.catalog_default_sort_field,
    sortType: settings.catalog_default_sort_type,
    country: settings.catalog_default_country,
    category: settings.catalog_default_category,
  }), [
    settings.catalog_default_category,
    settings.catalog_default_country,
    settings.catalog_default_list_type,
    settings.catalog_default_sort_field,
    settings.catalog_default_sort_type,
  ]);
  const compactAccountLabel = useMemo(() => {
    if (!user?.email) return "Đăng nhập";
    const localPart = decodeUnicode(user.email).split("@")[0] || "Tài khoản";
    return localPart.length > 12 ? `${localPart.slice(0, 12)}…` : localPart;
  }, [user]);

  const updateNotificationOverlayPosition = useCallback(() => {
    const desktopAnchor = desktopNotificationButtonRef.current;
    const mobileAnchor = mobileNotificationButtonRef.current;
    const anchor = desktopAnchor && window.getComputedStyle(desktopAnchor).display !== "none"
      ? desktopAnchor
      : mobileAnchor;
    if (!anchor) return;

    const rect = anchor.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const panelWidth = Math.min(620, viewportWidth - 32);
    const margin = 16;
    const top = Math.min(rect.bottom + 14, window.innerHeight - 32);
    const idealLeft = rect.right - panelWidth;
    const left = Math.max(margin, Math.min(idealLeft, viewportWidth - panelWidth - margin));

    setNotificationOverlayPosition({
      top,
      left,
      width: panelWidth,
    });
  }, []);

  useEffect(() => {
    if (!notificationsOpen) return;

    updateNotificationOverlayPosition();

    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";

    const handleViewportChange = () => {
      updateNotificationOverlayPosition();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeNotifications();
        desktopNotificationButtonRef.current?.focus();
        mobileNotificationButtonRef.current?.focus();
        return;
      }

      if (event.key !== "Tab") return;

      const desktopPanel = desktopNotificationPanelRef.current;
      const mobilePanel = mobileNotificationPanelRef.current;
      const panel = mobilePanel && window.getComputedStyle(mobilePanel).display !== "none"
        ? mobilePanel
        : desktopPanel;
      if (!panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter((node) => !node.hasAttribute("disabled") && node.tabIndex !== -1);

      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const focusPanel = window.setTimeout(() => {
      const desktopPanel = desktopNotificationPanelRef.current;
      const mobilePanel = mobileNotificationPanelRef.current;
      const panel = mobilePanel && window.getComputedStyle(mobilePanel).display !== "none"
        ? mobilePanel
        : desktopPanel;
      if (!panel) return;
      const firstFocusable = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable || panel).focus();
    }, 20);

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusPanel);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
    };
  }, [closeNotifications, notificationsOpen, updateNotificationOverlayPosition]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = String(event.key || "").toLowerCase();
      if (!key) return;
      const typing = isEditableTarget(event.target);

      if ((event.ctrlKey || event.metaKey) && key === "k") {
        event.preventDefault();
        openSearch();
        return;
      }

      if (!typing && event.altKey && !event.ctrlKey && !event.metaKey) {
        if (key === "1") {
          event.preventDefault();
          navigateDesktopRoute("/");
          return;
        }
        if (key === "2") {
          event.preventDefault();
          navigateDesktopRoute("/lich-su");
          return;
        }
        if (key === "3") {
          event.preventDefault();
          navigateDesktopRoute("/danh-sach-xem");
          return;
        }
        if (key === "4") {
          event.preventDefault();
          navigateDesktopRoute("/tai-xuong");
          return;
        }
      }

      if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (key === "n") {
          event.preventDefault();
          setAccountOpen(false);
          setShortcutsOpen(false);
          setNotificationsOpen((prev) => !prev);
          return;
        }

        if (event.shiftKey && event.key === "?") {
          event.preventDefault();
          setAccountOpen(false);
          setNotificationsOpen(false);
          setShortcutsOpen((prev) => !prev);
          return;
        }
      }

      if (event.key === "Escape" && shortcutsOpen) {
        event.preventDefault();
        setShortcutsOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [navigateDesktopRoute, openSearch, shortcutsOpen]);

  const openNotificationItem = (item: NotificationFeedItem) => {
    if (item.sourceIds && item.sourceIds.length > 0) {
      markAppNotificationsRead(item.sourceIds);
    } else if (item.sourceId) {
      markAppNotificationRead(item.sourceId);
    }
    closeNotifications();
    setMobileNavOpen(false);
  };

  const renderNotificationCard = (item: NotificationFeedItem, variant: "featured" | "regular" | "compact" = "regular") => {
    const onOpen = () => {
      openNotificationItem(item);
    };

    const isFeatured = variant === "featured";
    const isCompact = variant === "compact";

    return (
      <article
        key={item.id}
        className={`cp-notification-card ${isFeatured ? "cp-notification-card--featured" : ""} ${isCompact ? "cp-notification-card--compact" : ""}`}
      >
        <Link to={item.href} onClick={onOpen} className="cp-notification-card__media" aria-label={`${item.primaryActionLabel}: ${item.title}`}>
          <div className={`cp-notification-card__poster ${item.imageAspect === "poster" ? "cp-notification-card__poster--vertical" : ""}`}>
            {item.posterUrl ? (
              <img src={item.posterUrl} alt={item.title} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-slate-900 text-slate-300">
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6 fill-none stroke-current stroke-[1.8]">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.75 7.25A2.5 2.5 0 0 1 7.25 4.75h9.5a2.5 2.5 0 0 1 2.5 2.5v9.5a2.5 2.5 0 0 1-2.5 2.5h-9.5a2.5 2.5 0 0 1-2.5-2.5z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="m10 9.25 5 2.75-5 2.75z" />
                </svg>
              </div>
            )}
            <div className="cp-notification-card__shade" />
            {item.isLiveStatus && (
              <span className="cp-notification-card__live">
                <span className={`h-1.5 w-1.5 rounded-full ${item.accentDotClassName}`} aria-hidden="true" />
                Đang cập nhật
              </span>
            )}
          </div>
        </Link>

        <div className="cp-notification-card__body">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${item.badgeClassName}`}>
              {item.badgeLabel}
            </span>
            {item.unread && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-200">
                <span className={`h-2 w-2 rounded-full ${item.accentDotClassName}`} aria-hidden="true" />
                Chưa đọc
              </span>
            )}
            {item.groupedCount && item.groupedCount > 1 && (
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-1 text-[10px] font-semibold text-slate-300">
                {item.groupedCount} mục
              </span>
            )}
          </div>

          <Link to={item.href} onClick={onOpen} className={`mt-2 block line-clamp-2 font-semibold text-white transition hover:text-cinema-accent ${isFeatured ? "text-base" : "text-sm"}`}>
            {item.title}
          </Link>
          <p className={`mt-1 line-clamp-2 text-slate-300 ${isCompact ? "text-[11px]" : "text-xs"}`}>{item.subtitle}</p>

          <div className="cp-notification-card__footer">
            <span className="cp-notification-card__meta">{item.meta} • {formatNotificationTime(item.timestamp)}</span>
            <Link to={item.primaryActionHref} onClick={onOpen} className="cp-notification-card__cta">
              {item.primaryActionLabel}
            </Link>
          </div>
        </div>
      </article>
    );
  };

  const renderNotificationFeed = (compact = false) => {
    if (notificationFeedItems.length === 0) {
      return (
        <div className="cp-notification-empty">
          <p className="text-sm font-medium text-white">Chưa có mục nào trong nhóm này.</p>
          <p className="mt-1 text-xs text-slate-400">
            {isAndroidGuest
              ? "Guest Android chỉ hiện hoạt động tải xuống trong khu này."
              : "Thông báo mới sẽ xuất hiện ở đây khi có tập mới hoặc tiến trình tải."}
          </p>
        </div>
      );
    }

    const grouped = notificationFeedItems.reduce<Array<{ label: string; items: NotificationFeedItem[] }>>((acc, item) => {
      const existing = acc.find((group) => group.label === item.groupLabel);
      if (existing) {
        existing.items.push(item);
      } else {
        acc.push({ label: item.groupLabel, items: [item] });
      }
      return acc;
    }, []);

    return grouped.map((group, groupIndex) => (
      <section key={group.label} className="cp-notification-group">
        <div className="cp-notification-group__header">
          <span>{group.label}</span>
          <span>{group.items.length}</span>
        </div>
        <div className="space-y-2">
          {group.items.map((item, itemIndex) =>
            renderNotificationCard(item, compact ? "compact" : groupIndex === 0 && itemIndex === 0 ? "featured" : "regular")
          )}
        </div>
      </section>
    ));
  };

  const navClassName = ({ isActive }: { isActive: boolean }) =>
    isActive ? "cp-btn cp-nav-pill cp-nav-pill-active" : "cp-btn cp-nav-pill";

  const androidNavItems = [
    {
      id: "home" as const,
      href: "/",
      label: "Trang chủ",
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 10.5 12 3l9 7.5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5.5 9.5V20h13V9.5" />
        </svg>
      ),
    },
    {
      id: "discover" as const,
      href: defaultCatalogHref,
      label: "Khám phá",
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
          <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35" />
          <circle cx="11" cy="11" r="6" />
        </svg>
      ),
    },
    {
      id: "downloads" as const,
      href: "/tai-xuong",
      label: "Tải xuống",
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v11" />
          <path strokeLinecap="round" strokeLinejoin="round" d="m7.5 10.5 4.5 4.5 4.5-4.5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 20h14" />
        </svg>
      ),
    },
    {
      id: "account" as const,
      href: user ? "/tai-khoan" : "/auth",
      label: "Tài khoản",
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
          <circle cx="12" cy="8" r="3.2" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5.5 19a6.5 6.5 0 0 1 13 0" />
        </svg>
      ),
    },
  ];

  const notificationPortal =
    notificationsOpen && typeof document !== "undefined"
      ? createPortal(
          <div className="cp-notification-overlay" onClick={closeNotifications}>
            <div className="cp-notification-overlay__backdrop" />
            {!isAndroidCompact && (
              <div
                id="notification-overlay-panel"
                ref={desktopNotificationPanelRef}
                role="dialog"
                aria-modal="true"
                aria-label="Trung tâm thông báo"
                tabIndex={-1}
                className="cp-notification-overlay__panel cp-notification-overlay__panel--desktop"
                style={{
                  top: `${notificationOverlayPosition.top}px`,
                  left: `${notificationOverlayPosition.left}px`,
                  width: `${notificationOverlayPosition.width}px`,
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="cp-notification-panel-head">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cinema-accent">CyPhim Feed</p>
                    <h3 className="mt-1 text-lg font-semibold text-white">{isAndroidGuest ? "Hoạt động thiết bị" : "Trung tâm thông báo"}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                      {isAndroidGuest
                        ? "Trên Android guest, khu này chỉ giữ tiến trình tải xuống và các trạng thái thuần thiết bị."
                        : "Tập mới và tải xuống được gom thành một feed điện ảnh dễ quét."}
                    </p>
                  </div>
                  <button type="button" onClick={() => markAllAppNotificationsRead()} className="cp-notification-mark-all">
                    Đã đọc tất cả
                  </button>
                </div>

                <div className="cp-notification-stats">
                  <span><strong>{newEpisodeCount}</strong> Tập mới</span>
                  <span><strong>{activeDownloads.length}</strong> Đang tải</span>
                  <span><strong>{unreadCount}</strong> Chưa đọc</span>
                </div>

                <div className="cp-notification-filters">
                  {[
                    { key: "all", label: "Tất cả" },
                    { key: "episodes", label: `Tập mới (${newEpisodeCount})` },
                    { key: "downloads", label: `Tải xuống (${activeDownloads.length})` },
                    { key: "system", label: `Thông báo (${visibleNotifications.length})` },
                  ].map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setNotificationFilter(item.key as NotificationFilter)}
                      className={notificationFilter === item.key ? "is-active" : ""}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="cp-notification-overlay__scroll">
                  {renderNotificationFeed(false)}
                </div>

                <div className="cp-notification-footer">
                  <Link to="/tai-xuong" onClick={closeNotifications}>
                    Mở tải xuống
                  </Link>
                  <Link to="/cai-dat" onClick={closeNotifications}>
                    Mở cài đặt
                  </Link>
                </div>
              </div>
            )}
            <div
              ref={mobileNotificationPanelRef}
              role="dialog"
              aria-modal="true"
              aria-label="Trung tâm thông báo"
              tabIndex={-1}
              className={`cp-notification-mobile-sheet ${isAndroidCompact ? "cp-notification-mobile-sheet--android" : ""}`}
              onClick={(event) => event.stopPropagation()}
            >
              <div className="cp-notification-mobile-grip" aria-hidden="true" />
              <div className="cp-notification-panel-head">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cinema-accent">CyPhim Feed</p>
                  <h3 className="mt-1 text-lg font-semibold text-white">{isAndroidGuest ? "Hoạt động" : "Thông báo"}</h3>
                </div>
                <button type="button" onClick={closeNotifications} className="cp-notification-close" aria-label="Đóng thông báo">
                  ×
                </button>
              </div>
              <div className="cp-notification-stats">
                <span><strong>{newEpisodeCount}</strong> Tập mới</span>
                <span><strong>{activeDownloads.length}</strong> Tải</span>
                <span><strong>{unreadCount}</strong> Chưa đọc</span>
              </div>
              <div className="cp-notification-filters cp-notification-filters--mobile">
                {[
                  { key: "all", label: "Tất cả" },
                  { key: "episodes", label: "Tập mới" },
                  { key: "downloads", label: "Tải xuống" },
                  { key: "system", label: isAndroidGuest ? "Hoạt động" : "Thông báo" },
                ].map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setNotificationFilter(item.key as NotificationFilter)}
                    className={notificationFilter === item.key ? "is-active" : ""}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="cp-notification-overlay__scroll">
                {renderNotificationFeed(true)}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  const shortcutsPortal =
    !isAndroidCompact && shortcutsOpen && typeof document !== "undefined"
      ? createPortal(
          <div className="cp-shortcuts-overlay" onClick={() => setShortcutsOpen(false)}>
            <div className="cp-shortcuts-overlay__backdrop" />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Phím tắt desktop"
              tabIndex={-1}
              className="cp-shortcuts-panel"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="cp-shortcuts-panel__head">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cinema-accent">Desktop Flow</p>
                  <h3 className="mt-1 text-lg font-semibold text-white">Phím tắt nhanh</h3>
                  <p className="mt-1 text-xs text-slate-400">Tập trung vào các thao tác mở màn hình và feed nhanh trên desktop.</p>
                </div>
                <button type="button" onClick={() => setShortcutsOpen(false)} className="cp-notification-close" aria-label="Đóng phím tắt">
                  ×
                </button>
              </div>

              <div className="cp-shortcuts-list">
                {[
                  { keys: "Ctrl/Cmd + K", label: "Mở tìm kiếm" },
                  { keys: "N", label: "Mở hoặc đóng trung tâm thông báo" },
                  { keys: "Alt + 1", label: "Về trang chủ" },
                  { keys: "Alt + 2", label: "Mở lịch sử xem" },
                  { keys: "Alt + 3", label: "Mở danh sách xem" },
                  { keys: "Alt + 4", label: "Mở tải xuống" },
                  { keys: "Shift + /", label: "Hiện bảng phím tắt này" },
                  { keys: "Esc", label: "Đóng panel đang mở" },
                ].map((item) => (
                  <div key={item.keys} className="cp-shortcuts-row">
                    <span className="cp-shortcuts-row__label">{item.label}</span>
                    <span className="cp-shortcuts-row__keys">{item.keys}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <header className={`sticky top-0 z-40 ${UI_CLASSNAMES.headerShell} ${!isAndroidCompact ? "cp-desktop-titlebar-shell" : ""}`}>
        {isAndroidCompact ? (
          <div className="cp-android-header-shell">
            <div className="cp-android-appbar">
              <Link to="/" className="cp-brand-mark">
                <span className="cp-brand-copy">
                  <span className="cp-brand-wordmark">
                    <span className="cp-brand-wordmark__accent">Cy</span>Phim
                  </span>
                  <span className="cp-brand-submark">Cinema Library</span>
                </span>
              </Link>

              <div className="flex items-center gap-2">
                <Link to={user ? "/tai-khoan" : "/auth"} className="cp-btn cp-btn-ghost cp-android-account-button">
                  <span className="cp-android-account-badge" aria-hidden="true">
                    {user?.email?.[0]?.toUpperCase() || "C"}
                  </span>
                  <span className="flex min-w-0 flex-col items-start leading-tight">
                    <span>{compactAccountLabel}</span>
                    {user ? (
                      <span className={`text-[10px] ${runtimeStatus?.config.cloudEnabled ? "text-emerald-300" : "text-amber-300"}`}>
                        {runtimeStatus?.config.cloudEnabled ? "Cloud chính" : "Cache máy"}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="cp-desktop-titlebar mx-auto w-full max-w-7xl px-4 sm:px-8">
            <div
              className="cp-desktop-titlebar__row flex items-center justify-between gap-3 md:grid md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center md:gap-4"
              onPointerDown={handleTitlebarPointerDown}
              onDoubleClick={handleTitlebarDoubleClick}
            >
              <div className="flex items-center gap-3">
                <Link to="/" className="cp-brand-mark">
                  <span className="cp-brand-copy">
                    <span className="cp-brand-wordmark">
                      <span className="cp-brand-wordmark__accent">Cy</span>Phim
                    </span>
                    <span className="cp-brand-submark">Cinema Library</span>
                  </span>
                </Link>
              </div>

              <div className="hidden min-w-0 items-center gap-4 md:flex">
                <nav className="cp-topbar-nav min-w-0 items-center text-sm font-medium text-slate-100">
                  <NavLink to={defaultCatalogHref} className={navClassName}>
                    Khám phá
                  </NavLink>
                  <NavLink to="/lich-su" className={navClassName}>
                    Lịch sử xem
                  </NavLink>
                  <NavLink to="/danh-sach-xem" className={navClassName}>
                    Danh sách xem
                  </NavLink>
                </nav>

                <div className="cp-topbar-center-tools">
                  <div className="cp-desktop-titlebar__drag" data-tauri-drag-region aria-hidden="true" />
                  <button
                    type="button"
                    onClick={openSearch}
                    className="cp-btn cp-nav-pill cp-topbar-search"
                    aria-label="Mở tìm kiếm nhanh"
                    title="Tìm kiếm nhanh (Ctrl/Cmd+K)"
                  >
                    <span className="cp-topbar-search__icon">
                      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-4.35-4.35" />
                        <circle cx="11" cy="11" r="6" />
                      </svg>
                    </span>
                    <span className="cp-topbar-search__copy">
                      Tìm kiếm
                    </span>
                    <span className="cp-topbar-search__kbd">
                      <span className="cp-kbd-chip">Ctrl K</span>
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative hidden md:block">
                  <button
                    ref={desktopNotificationButtonRef}
                    type="button"
                    onClick={() => setNotificationsOpen((prev) => !prev)}
                    className="cp-btn cp-nav-pill relative px-3"
                    aria-label="Mở thông báo và tiến trình tải"
                    title="Thông báo"
                    aria-haspopup="dialog"
                    aria-expanded={notificationsOpen}
                    aria-controls="notification-overlay-panel"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4a2 2 0 0 1-.6-1.4V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 20a2 2 0 0 0 4 0" />
                    </svg>
                    {totalNotificationCount > 0 && (
                      <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-cinema-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {totalNotificationCount}
                      </span>
                    )}
                  </button>
                </div>

                {user ? (
                  <div className="relative hidden md:block">
                    <button
                      type="button"
                      onClick={() => setAccountOpen((prev) => !prev)}
                      className="cp-btn cp-nav-pill"
                    >
                      <span className="inline-block max-w-[170px] truncate align-middle">{user.email}</span> ▾
                    </button>
                    {accountOpen && (
                      <div className="cp-panel absolute right-0 top-[calc(100%+0.5rem)] w-72 space-y-3 p-3">
                        <div className="grid grid-cols-3 gap-2">
                          <article className="cp-compact-info-card p-2 text-center">
                            <p className="text-xs font-semibold text-cinema-accentSoft">Xu hướng</p>
                            <p className="mt-1 text-sm font-bold text-white">Top 10</p>
                          </article>
                          <article className="cp-compact-info-card p-2 text-center">
                            <p className="text-xs font-semibold text-emerald-200">Xem tiếp</p>
                            <p className="mt-1 text-sm font-bold text-white">{continueCount}</p>
                          </article>
                          <article className="cp-compact-info-card p-2 text-center">
                            <p className="text-xs font-semibold text-sky-200">Yêu thích</p>
                            <p className="mt-1 text-sm font-bold text-white">{favoriteCount}</p>
                          </article>
                          <article className="cp-compact-info-card p-2 text-center">
                            <p className="text-xs font-semibold text-cinema-accentSoft">Tập mới</p>
                            <p className="mt-1 text-sm font-bold text-white">{newEpisodeCount}</p>
                          </article>
                        </div>

                        <Link to="/xep-hang" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                          Bảng xếp hạng quốc tế
                        </Link>
                        <Link to="/danh-sach-xem" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                          Danh sách xem
                        </Link>
                        <Link to="/tai-khoan" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                          Account Hub
                        </Link>
                        {isAdminUser && (
                          <Link to="/admin" className="cp-btn cp-btn-primary w-full justify-start text-sm">
                            Bảng admin
                          </Link>
                        )}
                        <Link to="/tai-xuong" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                          Phim đã tải
                        </Link>
                        <Link to="/cai-dat" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                          Cài đặt
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setAccountOpen(false);
                            setNotificationsOpen(false);
                            setShortcutsOpen(true);
                          }}
                          className="cp-btn cp-btn-ghost w-full justify-start text-sm"
                        >
                          Phím tắt
                        </button>
                        <button
                          type="button"
                          onClick={() => signOut()}
                          className="cp-btn cp-btn-ghost w-full justify-start text-sm"
                        >
                          Đăng xuất
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <Link to="/auth" className="hidden cp-btn cp-btn-primary md:inline-flex">
                    Đăng nhập
                  </Link>
                )}

                {isDesktopRuntime ? (
                  <div className="cp-desktop-window-controls" aria-label="Điều khiển cửa sổ">
                    <button
                      type="button"
                      className="cp-desktop-window-control"
                      aria-label="Thu nhỏ cửa sổ"
                      title="Thu nhỏ"
                      onClick={handleMinimizeWindow}
                    >
                      <span className="cp-desktop-window-icon cp-desktop-window-icon--minimize" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="cp-desktop-window-control"
                      aria-label="Phóng to hoặc khôi phục cửa sổ"
                      title="Phóng to hoặc khôi phục"
                      onClick={handleToggleMaximizeWindow}
                    >
                      <span className="cp-desktop-window-icon cp-desktop-window-icon--maximize" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="cp-desktop-window-control cp-desktop-window-control--close"
                      aria-label="Đóng cửa sổ"
                      title="Đóng"
                      onClick={handleCloseWindow}
                    >
                      <span className="cp-desktop-window-icon cp-desktop-window-icon--close" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}

                {isDesktopRuntime ? (
                  <div className="cp-desktop-resize-handles" aria-hidden="true">
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--north" onPointerDown={startResizeDrag("North")} />
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--east" onPointerDown={startResizeDrag("East")} />
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--south" onPointerDown={startResizeDrag("South")} />
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--west" onPointerDown={startResizeDrag("West")} />
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--north-east" onPointerDown={startResizeDrag("NorthEast")} />
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--north-west" onPointerDown={startResizeDrag("NorthWest")} />
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--south-east" onPointerDown={startResizeDrag("SouthEast")} />
                    <span className="cp-desktop-resize-handle cp-desktop-resize-handle--south-west" onPointerDown={startResizeDrag("SouthWest")} />
                  </div>
                ) : null}

                <button
                  ref={mobileNotificationButtonRef}
                  type="button"
                  onClick={() => setNotificationsOpen((prev) => !prev)}
                  className="cp-btn cp-btn-ghost relative md:hidden"
                  aria-label={isAndroidGuest ? "Mở hoạt động thiết bị" : "Mở thông báo"}
                  aria-haspopup="dialog"
                  aria-expanded={notificationsOpen}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4a2 2 0 0 1-.6-1.4V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 20a2 2 0 0 0 4 0" />
                  </svg>
                  {totalNotificationCount > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-cinema-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {totalNotificationCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  aria-label={mobileNavOpen ? "Đóng menu điều hướng" : "Mở menu điều hướng"}
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((prev) => !prev)}
                  className="cp-btn cp-btn-ghost md:hidden"
                >
                  {mobileNavOpen ? "Đóng" : "Menu"}
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 md:hidden">
              <Link to={defaultCatalogHref} className="cp-btn cp-btn-ghost min-h-11 justify-center text-sm">
                Khám phá
              </Link>
              <button
                type="button"
                onClick={openSearch}
                className="cp-btn cp-btn-ghost min-h-11 justify-center text-sm"
              >
                Tìm phim
              </button>
              <Link to="/tai-khoan" className="cp-btn cp-btn-primary min-h-11 justify-center text-sm">
                Tài khoản
              </Link>
            </div>

            {mobileNavOpen && (
              <div className="cp-panel mt-3 space-y-3 p-3 md:hidden">
                <nav className="grid grid-cols-2 gap-2 text-sm font-medium text-slate-100">
                  <NavLink to="/" end className={navClassName}>
                    Trang chủ
                  </NavLink>
                  <NavLink to="/lich-su" className={navClassName}>
                    Lịch sử
                  </NavLink>
                  <NavLink to={defaultCatalogHref} className={navClassName}>
                    Khám phá
                  </NavLink>
                  <NavLink to="/danh-sach-xem" className={navClassName}>
                    Danh sách xem
                  </NavLink>
                  <NavLink to="/xep-hang" className={navClassName}>
                    Xếp hạng
                  </NavLink>
                  <NavLink to="/tai-khoan" className={navClassName}>
                    Tài khoản
                  </NavLink>
                  <NavLink to="/tai-xuong" className={navClassName}>
                    Phim đã tải
                  </NavLink>
                  <NavLink to="/cai-dat" className={navClassName}>
                    Cài đặt
                  </NavLink>
                </nav>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      {isAndroidGuest ? "Hoạt động thiết bị" : "Thông báo nhanh"}
                    </p>
                    <span className="cp-chip">{totalNotificationCount}</span>
                  </div>
                  {notificationFeedItems.length > 0 ? (
                    notificationFeedItems.slice(0, 3).map((item) => renderNotificationCard(item, "compact"))
                  ) : (
                    <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.03] p-3 text-xs text-slate-400">
                      {isAndroidGuest ? "Guest Android chỉ hiện hoạt động tải xuống tại đây." : "Chưa có thông báo mới."}
                    </div>
                  )}
                </div>

                {user ? (
                  <div className="space-y-2">
                    <p className="truncate text-xs text-slate-300">{user.email}</p>
                    {isAdminUser && (
                      <Link to="/admin" className="cp-btn cp-btn-primary w-full">
                        Bảng admin
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => signOut()}
                      className="cp-btn cp-btn-ghost w-full"
                    >
                      Đăng xuất
                    </button>
                  </div>
                ) : (
                  <Link to="/auth" className="cp-btn cp-btn-primary w-full">
                    Đăng nhập
                  </Link>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {isAndroidCompact && routeChrome.showBottomNav && (
        <nav className="cp-android-bottom-nav" aria-label="Điều hướng chính Android">
          {androidNavItems.map((item) => {
            const active = routeChrome.activeAndroidNav === item.id;
            return (
              <Link
                key={item.id}
                to={item.href}
                className={`cp-android-bottom-nav__item ${active ? "is-active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <span className="cp-android-bottom-nav__icon">{item.icon}</span>
                <span className="cp-android-bottom-nav__label">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}

      {notificationPortal}
      {shortcutsPortal}
    </>
  );
}
