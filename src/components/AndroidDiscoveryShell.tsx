import type { FormEventHandler, ReactNode } from "react";

interface AndroidDiscoveryShellProps {
  title: string;
  searchValue: string;
  /** Mở sẵn bàn phím khi người dùng vừa bấm nút tìm trên thanh trên cùng. */
  autoFocusSearch?: boolean;
  searchPlaceholder?: string;
  searchButtonLabel?: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: FormEventHandler<HTMLFormElement>;
  modeSwitch?: ReactNode;
  chips?: ReactNode;
  children?: ReactNode;
}

export function AndroidDiscoveryShell({
  title,
  searchValue,
  autoFocusSearch = false,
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
        <h1>{title}</h1>
      </header>

      <div className="cp-android-discover-suite cp-reveal" style={{ animationDelay: "20ms" }}>
        <form onSubmit={onSearchSubmit} className="cp-android-discover-search">
          <span className="cp-android-discover-search__icon material-symbols-outlined" aria-hidden="true">search</span>
          <input
            type="search"
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder={searchPlaceholder}
            className="cp-input cp-android-discover-search__input"
            aria-label="Từ khóa tìm kiếm"
            autoFocus={autoFocusSearch}
          />
          <button type="submit" aria-label="Tìm kiếm" className="cp-android-discover-search__submit">
            <span className="material-symbols-outlined" aria-hidden="true">search</span>
            {searchButtonLabel}
          </button>
        </form>

        {modeSwitch && <div className="cp-android-discover-mode">{modeSwitch}</div>}
        {chips && <div className="cp-android-discover-chips">{chips}</div>}
      </div>

      {children}
    </>
  );
}
