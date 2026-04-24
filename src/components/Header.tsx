import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getTrackedNewEpisodeCount, getTrackedNewEpisodeEntries, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { decodeUnicode } from "../services/api";
import { getAppNotifications, getUnreadAppNotificationsCount, markAllAppNotificationsRead, onAppNotificationsUpdated, type AppNotificationItem } from "../services/app-notifications";
import { getContinueWatching, getFavorites, onLibraryUpdated, type ContinueWatchingItem } from "../services/library";
import { getOfflineDownloads, onOfflineDownloadsUpdated, type OfflineDownloadItem } from "../services/offline-downloads";
import type { Movie } from "../types/movie";

export function Header() {
  const episodeTracker = useEpisodeTrackerSnapshot();
  const { user, signOut } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationFilter, setNotificationFilter] = useState<"all" | "episodes" | "downloads" | "system">("all");
  const [notifications, setNotifications] = useState<AppNotificationItem[]>(getAppNotifications());
  const [downloads, setDownloads] = useState<OfflineDownloadItem[]>(getOfflineDownloads());
  const [continueCount, setContinueCount] = useState(getContinueWatching().length);
  const [favoriteCount, setFavoriteCount] = useState(getFavorites().length);
  const [continueItems, setContinueItems] = useState<ContinueWatchingItem[]>(getContinueWatching());
  const [favoriteItems, setFavoriteItems] = useState<Movie[]>(getFavorites());
  const location = useLocation();

  useEffect(() => {
    setMobileNavOpen(false);
    setAccountOpen(false);
    setNotificationsOpen(false);
  }, [location.pathname, location.search]);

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

  const resolveMovieLabel = (movieSlug: string): string => {
    const continueMatch = continueItems.find((item) => item.movieSlug === movieSlug)?.movieName;
    if (continueMatch) return decodeUnicode(continueMatch);
    const favoriteMatch = favoriteItems.find((movie) => movie.slug === movieSlug)?.name;
    if (favoriteMatch) return decodeUnicode(favoriteMatch);
    return decodeUnicode(movieSlug);
  };

  const unreadCount = useMemo(() => getUnreadAppNotificationsCount(), [notifications]);
  const activeDownloads = useMemo(() => downloads.filter((item) => item.status === "downloading"), [downloads]);
  const latestNotifications = useMemo(() => notifications.slice(0, 5), [notifications]);
  const newEpisodeEntries = useMemo(() => getTrackedNewEpisodeEntries().slice(0, 4), [episodeTracker]);
  const newEpisodeCount = useMemo(() => getTrackedNewEpisodeCount(), [episodeTracker]);
  const totalNotificationCount = unreadCount + activeDownloads.length + newEpisodeCount;

  const notificationFeedItems = useMemo(() => {
    const episodeItems = newEpisodeEntries.map((entry) => ({
      id: `episode-${entry.movieSlug}`,
      category: "episodes" as const,
      title: "Có tập mới",
      subtitle: `${resolveMovieLabel(entry.movieSlug)} • ${decodeUnicode(entry.lastKnownEpisode)}`,
      meta: "Theo dõi phim bộ",
      accentClassName: "border-emerald-500/30 bg-emerald-500/10 text-emerald-100",
    }));

    const downloadItems = activeDownloads.slice(0, 4).map((item) => ({
      id: `download-${item.id}`,
      category: "downloads" as const,
      title: `${item.movieName} - ${item.episodeName}`,
      subtitle: item.progressLabel,
      meta: "Tải xuống",
      accentClassName: "border-amber-500/30 bg-amber-500/10 text-amber-100",
    }));

    const systemItems = latestNotifications.map((item) => ({
      id: `system-${item.id}`,
      category: "system" as const,
      title: item.title,
      subtitle: item.message,
      meta: item.read ? "Hệ thống" : "Chưa đọc",
      accentClassName: item.read
        ? "border-slate-500/20 bg-white/[0.04] text-slate-200"
        : "border-sky-500/30 bg-sky-500/10 text-sky-100",
    }));

    const merged = [...episodeItems, ...downloadItems, ...systemItems];
    if (notificationFilter === "all") return merged;
    return merged.filter((item) => item.category === notificationFilter);
  }, [activeDownloads, latestNotifications, newEpisodeEntries, notificationFilter, resolveMovieLabel]);

  const navClassName = ({ isActive }: { isActive: boolean }) =>
    isActive ? "cp-btn cp-nav-pill cp-nav-pill-active" : "cp-btn cp-nav-pill";

  return (
    <header className={`sticky top-0 z-40 ${UI_CLASSNAMES.headerShell}`}>
      <div className="mx-auto w-full max-w-7xl px-4 py-3 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="cp-brand-mark">
              <span className="cp-brand-seal" aria-hidden="true">C</span>
              <span className="flex flex-col">
                <span className="cp-brand-wordmark">CyPhim</span>
                <span className="cp-brand-submark">Cinema Library</span>
              </span>
            </Link>
          </div>

          <nav className="hidden items-center gap-2 text-sm font-medium text-slate-100 md:flex">
            <NavLink to="/" end className={navClassName}>
              Trang chủ
            </NavLink>
            <NavLink to="/danh-sach/phim-moi-cap-nhat" className={navClassName}>
              Khám phá
            </NavLink>
            <NavLink to="/lich-su" className={navClassName}>
              Lịch sử xem
            </NavLink>
            <NavLink to="/danh-sach-xem" className={navClassName}>
              Danh sách xem
            </NavLink>
          </nav>

          <div className="flex items-center gap-2">
            <div className="relative hidden md:block">
              <button
                type="button"
                onClick={() => setNotificationsOpen((prev) => !prev)}
                className="cp-btn cp-nav-pill relative px-3"
                aria-label="Mở thông báo và tiến trình tải"
                title="Thông báo"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4a2 2 0 0 1-.6-1.4V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 20a2 2 0 0 0 4 0" />
                </svg>
                {totalNotificationCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-[#e50914] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {totalNotificationCount}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="cp-panel absolute right-0 top-[calc(100%+0.5rem)] w-[28rem] overflow-hidden p-3 shadow-2xl">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Trung tâm thông báo</h3>
                      <p className="mt-1 text-xs text-slate-400">Theo dõi tập mới, tải xuống và thông báo hệ thống ở một nơi.</p>
                    </div>
                    <button type="button" onClick={() => markAllAppNotificationsRead()} className="text-xs text-slate-400 hover:text-white">
                      Đánh dấu đã đọc
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <article className="cp-compact-info-card p-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tập mới</p>
                      <p className="mt-1 text-lg font-bold text-white">{newEpisodeCount}</p>
                    </article>
                    <article className="cp-compact-info-card p-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Đang tải</p>
                      <p className="mt-1 text-lg font-bold text-white">{activeDownloads.length}</p>
                    </article>
                    <article className="cp-compact-info-card p-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Chưa đọc</p>
                      <p className="mt-1 text-lg font-bold text-white">{unreadCount}</p>
                    </article>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {[
                      { key: "all", label: "Tất cả" },
                      { key: "episodes", label: "Tập mới" },
                      { key: "downloads", label: "Tải xuống" },
                      { key: "system", label: "Hệ thống" },
                    ].map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setNotificationFilter(item.key as typeof notificationFilter)}
                        className={`cp-chip border text-xs transition ${
                          notificationFilter === item.key
                            ? "border-[#e50914]/60 bg-[#e50914]/15 text-white"
                            : "border-white/10 hover:border-white/30 hover:text-white"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <div className="mt-4 max-h-[24rem] space-y-2 overflow-y-auto pr-1">
                    {notificationFeedItems.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] px-4 py-5 text-center">
                        <p className="text-sm font-medium text-white">Chưa có mục nào trong nhóm này.</p>
                        <p className="mt-1 text-xs text-slate-400">Thông báo mới sẽ xuất hiện ở đây khi có tập mới, tiến trình tải hoặc sự kiện hệ thống.</p>
                      </div>
                    ) : (
                      notificationFeedItems.map((item) => (
                        <article key={item.id} className={`rounded-2xl border px-3 py-3 ${item.accentClassName}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{item.meta}</p>
                              <p className="mt-1 line-clamp-2 text-sm font-semibold text-white">{item.title}</p>
                              <p className="mt-1 line-clamp-2 text-xs opacity-90">{item.subtitle}</p>
                            </div>
                          </div>
                        </article>
                      ))
                    )}
                  </div>

                  <div className="mt-4 flex gap-2">
                    <Link to="/tai-xuong" className="cp-btn cp-btn-secondary flex-1 justify-center text-xs">
                      Mở tải xuống
                    </Link>
                    <Link to="/cai-dat" className="cp-btn cp-btn-ghost flex-1 justify-center text-xs">
                      Mở cài đặt
                    </Link>
                  </div>
                </div>
              )}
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
                        <p className="text-xs font-semibold text-amber-200">Xu hướng</p>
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
                        <p className="text-xs font-semibold text-amber-200">Tập mới</p>
                        <p className="mt-1 text-sm font-bold text-white">{newEpisodeCount}</p>
                      </article>
                    </div>

                    <Link to="/xep-hang" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                      Bảng xếp hạng quốc tế
                    </Link>
                    <Link to="/tai-xuong" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                      Phim đã tải
                    </Link>
                    <Link to="/cai-dat" className="cp-btn cp-btn-ghost w-full justify-start text-sm">
                      Cài đặt
                    </Link>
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

        {mobileNavOpen && (
          <div className="cp-panel mt-3 space-y-3 p-3 md:hidden">
            <nav className="grid grid-cols-2 gap-2 text-sm font-medium text-slate-100">
              <NavLink to="/" end className={navClassName}>
                Trang chủ
              </NavLink>
              <NavLink to="/lich-su" className={navClassName}>
                Lịch sử
              </NavLink>
              <NavLink to="/danh-sach/phim-moi-cap-nhat" className={navClassName}>
                Khám phá
              </NavLink>
              <NavLink to="/danh-sach-xem" className={navClassName}>
                Danh sách xem
              </NavLink>
              <NavLink to="/xep-hang" className={navClassName}>
                Xếp hạng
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
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Thông báo nhanh</p>
                <span className="cp-chip">{totalNotificationCount}</span>
              </div>
              {notificationFeedItems.slice(0, 4).length > 0 ? notificationFeedItems.slice(0, 4).map((item) => (
                <div key={item.id} className={`rounded-xl border p-2 text-xs ${item.accentClassName}`}>
                  <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">{item.meta}</p>
                  <p className="mt-1 font-semibold text-white">{item.title}</p>
                  <p className="mt-1 opacity-90">{item.subtitle}</p>
                </div>
              )) : (
                <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.03] p-3 text-xs text-slate-400">
                  Chưa có thông báo mới.
                </div>
              )}
            </div>

            {user ? (
              <div className="space-y-2">
                <p className="truncate text-xs text-slate-300">{user.email}</p>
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
    </header>
  );
}
