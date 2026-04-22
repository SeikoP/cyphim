import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

export function Header() {
  const { user, signOut } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname, location.search]);

  const navClassName = ({ isActive }: { isActive: boolean }) =>
    `cp-btn border ${isActive
      ? "border-[#ff6a6a66] bg-[linear-gradient(135deg,#b90d16,#e50914_52%,#ff5252)] text-white"
      : "border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0d0d0dd9] backdrop-blur-xl">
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
            <NavLink to="/tim-kiem" className={navClassName}>
              Tìm kiếm
            </NavLink>
            <NavLink to="/cai-dat" className={navClassName}>
              Cài đặt
            </NavLink>
            <NavLink to="/xep-hang" className={navClassName}>
              Xếp hạng
            </NavLink>
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <div className="hidden items-center gap-2 md:flex">
                <span className="max-w-[170px] truncate text-xs text-slate-300">{user.email}</span>
                <button
                  type="button"
                  onClick={() => signOut()}
                  className="cp-btn cp-btn-ghost"
                >
                  Đăng xuất
                </button>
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
              <NavLink to="/tim-kiem" className={navClassName}>
                Tìm kiếm
              </NavLink>
              <NavLink to="/cai-dat" className={navClassName}>
                Cài đặt
              </NavLink>
              <NavLink to="/xep-hang" className={navClassName}>
                Xếp hạng
              </NavLink>
            </nav>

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
