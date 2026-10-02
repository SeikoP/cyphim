import type { FormEventHandler, ReactNode } from "react";
import { AndroidPillButton } from "../features/android-design-system/AndroidAction";
import { AndroidSearchField } from "../features/android-design-system/AndroidSearchField";
import packageInfo from "../../package.json";

interface AndroidDiscoveryShellProps {
  eyebrow?: string;
  version?: string;
  title: string;
  searchValue: string;
  searchPlaceholder?: string;
  searchButtonLabel?: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: FormEventHandler<HTMLFormElement>;
  modeSwitch?: ReactNode;
  chips?: ReactNode;
  children?: ReactNode;
}

export function AndroidDiscoveryShell({
  eyebrow = "CINEMA LIBRARY",
  version = `Bản v${packageInfo.version}`,
  title,
  searchValue,
  searchPlaceholder = "Tìm tên phim, diễn viên, đạo diễn...",
  searchButtonLabel = "Tìm",
  onSearchChange,
  onSearchSubmit,
  modeSwitch,
  chips,
  children,
}: AndroidDiscoveryShellProps) {
  return (
    <>
      <header className="cp-android-discover-hero cp-reveal">
        <div className="cp-android-discover-hero__copy">
          <p className="cp-android-discover-hero__eyebrow">
            <span>{eyebrow}</span>
            <span className="cp-android-discover-hero__dot" aria-hidden="true" />
            <span className="cp-android-discover-hero__version">{version}</span>
          </p>
          <h1>{title}</h1>
        </div>
        <div className="cp-android-discover-hero__status">
          <span className="cp-android-discover-hero__ping" aria-hidden="true" />
          <span>Đã đồng bộ</span>
        </div>
      </header>

      <div className="cp-android-discover-suite cp-reveal" style={{ animationDelay: "20ms" }}>
        <form onSubmit={onSearchSubmit} className="cp-android-discover-search">
          <span className="cp-android-discover-search__icon material-symbols-outlined" aria-hidden="true">search</span>
          <AndroidSearchField
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            className="cp-android-discover-search__input"
            aria-label="Từ khóa tìm kiếm"
          />
          <AndroidPillButton
            type="submit"
            variant="primary"
            aria-label="Tìm kiếm"
            className="cp-android-discover-search__submit"
          >
            <span className="material-symbols-outlined" aria-hidden="true">search</span>
            {searchButtonLabel}
          </AndroidPillButton>
        </form>

        {modeSwitch && <div className="cp-android-discover-mode">{modeSwitch}</div>}
        {chips && <div className="cp-android-discover-chips">{chips}</div>}
      </div>

      {children}
    </>
  );
}
