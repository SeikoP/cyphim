import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useOverlayLayer } from "../../contexts/use-overlay-layer";

interface DesktopAccountMenuProps {
  email?: string;
  accountLabel: string;
  isAdmin: boolean;
  onSignOut: () => void;
}

const MENU_LINKS = [
  { to: "/xep-hang", label: "Bảng xếp hạng quốc tế" },
  { to: "/danh-sach-xem", label: "Danh sách xem" },
  { to: "/tai-khoan", label: "Tài khoản" },
  { to: "/tai-xuong", label: "Phim đã tải" },
  { to: "/cai-dat", label: "Cài đặt" },
];

function AccountIdentity({ email, accountLabel }: { email: string; accountLabel: string }) {
  return (
    <div className="cp-account-menu__identity">
      <span className="cp-account-menu__avatar" aria-hidden="true">
        {email.trim().charAt(0).toUpperCase() || "C"}
      </span>
      <span className="min-w-0">
        <strong>{accountLabel}</strong>
        <em>{email}</em>
      </span>
    </div>
  );
}

function AccountMenuPanel({
  email,
  accountLabel,
  isAdmin,
  onSignOut,
  onNavigate,
}: DesktopAccountMenuProps & { onNavigate: () => void }) {
  return (
    <div className={`cp-panel cp-account-menu absolute right-0 top-[calc(100%+0.5rem)] ${email ? "" : "cp-account-menu--guest"}`}>
      {email && <AccountIdentity email={email} accountLabel={accountLabel} />}
      <div className="cp-account-menu__actions">
        {MENU_LINKS.map((item) => (
          <Link key={item.to} to={item.to} onClick={onNavigate} className="cp-account-menu__item">
            {item.label}
          </Link>
        ))}
        {isAdmin && (
          <Link to="/admin" onClick={onNavigate} className="cp-account-menu__item cp-account-menu__item--primary">
            Bảng admin
          </Link>
        )}
        {email && (
          <button type="button" onClick={onSignOut} className="cp-account-menu__item cp-account-menu__item--danger">
            Đăng xuất
          </button>
        )}
      </div>
    </div>
  );
}

export function DesktopAccountMenu({ email, accountLabel, isAdmin, onSignOut }: DesktopAccountMenuProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  useOverlayLayer(open, close);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!anchorRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  return (
    <div ref={anchorRef} className="cp-account-menu-anchor relative hidden md:block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="cp-btn cp-nav-pill"
        aria-label={email ? undefined : "Mở menu"}
        aria-expanded={open}
      >
        <span className="inline-block max-w-[170px] truncate align-middle">{email || "Menu"}</span> ▾
      </button>
      {open && (
        <AccountMenuPanel
          email={email}
          accountLabel={accountLabel}
          isAdmin={isAdmin}
          onSignOut={onSignOut}
          onNavigate={close}
        />
      )}
    </div>
  );
}
