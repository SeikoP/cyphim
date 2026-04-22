import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getAppNotifications, getUnreadAppNotificationsCount, markAllAppNotificationsRead, onAppNotificationsUpdated, type AppNotificationItem } from "../services/app-notifications";
import { getContinueWatching, getFavorites, onLibraryUpdated } from "../services/library";
import { getOfflineDownloads, onOfflineDownloadsUpdated, type OfflineDownloadItem } from "../services/offline-downloads";

export function Header() {
  const { user, signOut } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotificationItem[]>(getAppNotifications());
  const [downloads, setDownloads] = useState<OfflineDownloadItem[]>(getOfflineDownloads());
  const [continueCount, setContinueCount] = useState(getContinueWatching().length);
  const [favoriteCount, setFavoriteCount] = useState(getFavorites().length);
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
      setContinueCount(getContinueWatching().length);
      setFavoriteCount(getFavorites().length);
    };
    syncLibrary();
    return onLibraryUpdated(syncLibrary);
  }, []);

  const unreadCount = useMemo(() => getUnreadAppNotificationsCount(), [notifications]);
  const activeDownloads = useMemo(() => downloads.filter((item) => item.status === "downloading"), [downloads]);
  const latestNotifications = useMemo(() => notifications.slice(0, 5), [notifications]);

  const navClassName = ({ isActive }: { isActive: boolean }) =>
    isActive ? "cp-btn cp-btn-primary" : "cp-btn cp-btn-ghost";

  return (
    <header className={`sticky top-0 z-40 border-b border-white/10 ${UI_CLASSNAMES.headerShell}`}>
      <div className="mx-auto w-full max-w-7xl px-4 py-3 sm:px-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="text-2xl font-extrabold uppercase tracking-[0.15em] text-[#ff5a5a]">
              CyPhim
            </Link>
            <span className="cp-kbd-chip hidden sm:inline-flex">
              Bản desktop
            </span>
          </div>

          <nav className="hidden items-center gap-2 text-sm font-medium text-slate-100 md:flex">
            <NavLink to="/" end className={navClassName}>
              Trang chủ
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
                className="cp-btn cp-btn-ghost relative px-3"
                aria-label="Mở thông báo và tiến trình tải"
                title="Thông báo"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 fill-none stroke-current stroke-2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4a2 2 0 0 1-.6-1.4V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10 20a2 2 0 0 0 4 0" />
                </svg>
                {(unreadCount > 0 || activeDownloads.length > 0) && (
                  <span className="absolute -right-1 -top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-[#e50914] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount + activeDownloads.length}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <div className="cp-panel absolute right-0 top-[calc(100%+0.5rem)] w-[24rem] space-y-4 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">Trung tâm thông báo</h3>
                    <button type="button" onClick={() => markAllAppNotificationsRead()} className="text-xs text-slate-400 hover:text-white">
                      Đánh dấu đã đọc
                    </button>
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tiến trình tải</p>
                    {activeDownloads.length === 0 ? (
                      <p className="text-xs text-slate-500">Không có tác vụ tải đang chạy.</p>
                    ) : (
                      activeDownloads.slice(0, 4).map((item) => (
                        <div key={item.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-2">
                          <p className="line-clamp-1 text-xs font-semibold text-white">{item.movieName} - {item.episodeName}</p>
                          <p className="mt-1 text-[11px] text-amber-200">{item.progressLabel}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tập mới và hệ thống</p>
                    {latestNotifications.length === 0 ? (
                      <p className="text-xs text-slate-500">Chưa có thông báo mới.</p>
                    ) : (
                      latestNotifications.map((item) => (
                        <div key={item.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-2">
                          <p className="text-xs font-semibold text-white">{item.title}</p>
                          <p className="mt-1 text-[11px] text-slate-400">{item.message}</p>
                        </div>
                      ))
                    )}
                  </div>

                  <Link to="/tai-xuong" className="cp-btn cp-btn-secondary w-full justify-center text-xs">
                    Mở khu vực phim đã tải
                  </Link>
                </div>
              )}
            </div>

            {user ? (
              <div className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setAccountOpen((prev) => !prev)}
                  className="cp-btn border border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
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
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Thông báo nhanh</p>
              {activeDownloads.length > 0 && activeDownloads.slice(0, 2).map((item) => (
                <div key={item.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-2 text-xs text-slate-300">
                  <p className="font-semibold text-white">{item.movieName} - {item.episodeName}</p>
                  <p className="mt-1 text-amber-200">{item.progressLabel}</p>
                </div>
              ))}
              {latestNotifications.slice(0, 2).map((item) => (
                <div key={item.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-2 text-xs text-slate-300">
                  <p className="font-semibold text-white">{item.title}</p>
                  <p className="mt-1 text-slate-400">{item.message}</p>
                </div>
              ))}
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
