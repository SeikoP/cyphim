import type { FormEventHandler, ReactNode } from "react";

interface AndroidDiscoverySuggestion {
  label: string;
  onClick: () => void;
}

interface AndroidDiscoveryShellProps {
  eyebrow?: string;
  title: string;
  summary: string;
  heroPosterUrl?: string;
  heroMeta?: string[];
  searchValue: string;
  searchPlaceholder?: string;
  searchButtonLabel?: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: FormEventHandler<HTMLFormElement>;
  headerActions?: ReactNode;
  suggestions?: AndroidDiscoverySuggestion[];
  controls?: ReactNode;
  sessionTitle?: string;
  sessionSummary?: string;
  sessionChips?: string[];
  activeFilters?: ReactNode;
  children?: ReactNode;
}

export function AndroidDiscoveryShell({
  title,
  summary,
  searchValue,
  searchPlaceholder = "Tên Việt hoặc tên gốc...",
  searchButtonLabel = "Tìm",
  onSearchChange,
  onSearchSubmit,
  headerActions,
  controls,
  children,
}: AndroidDiscoveryShellProps) {
  return (
    <>
      <div className="cp-android-sticky-controls cp-reveal" style={{ animationDelay: "20ms" }}>
        <div className="cp-android-discovery-search">
          <div className="cp-android-discovery-search__head">
            <div className="min-w-0">
              <h1>{title}</h1>
              <p>{summary}</p>
            </div>
            {headerActions}
          </div>
          <form onSubmit={onSearchSubmit} className="flex items-center gap-2">
            <div className="cp-search-command__input-wrap flex-1">
              <span className="cp-search-command__icon">⌕</span>
              <input
                value={searchValue}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder={searchPlaceholder}
                className="cp-input cp-search-command__input"
                aria-label="Từ khóa tìm kiếm"
              />
            </div>
            <button type="submit" aria-label="Tìm kiếm" className="cp-btn cp-btn-primary shrink-0 px-4">
              {searchButtonLabel}
            </button>
          </form>

          {controls && <div className="mt-2">{controls}</div>}
        </div>
      </div>

      {children}
    </>
  );
}
