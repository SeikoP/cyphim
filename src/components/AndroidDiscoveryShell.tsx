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
  suggestions?: AndroidDiscoverySuggestion[];
  controls: ReactNode;
  sessionTitle: string;
  sessionSummary: string;
  sessionChips?: string[];
  activeFilters?: ReactNode;
  children: ReactNode;
}

export function AndroidDiscoveryShell({
  eyebrow = "Khám phá",
  title,
  summary,
  heroPosterUrl,
  heroMeta = [],
  searchValue,
  searchPlaceholder = "Tên Việt hoặc tên gốc...",
  searchButtonLabel = "Tìm",
  onSearchChange,
  onSearchSubmit,
  suggestions = [],
  controls,
  sessionTitle,
  sessionSummary,
  sessionChips = [],
  activeFilters,
  children,
}: AndroidDiscoveryShellProps) {
  return (
    <>
      <div className="cp-detail-section cp-reveal cp-android-discovery-hero p-4">
        <div className="flex items-start gap-4">
          {heroPosterUrl && (
            <div className="cp-android-discovery-hero__poster">
              <img src={heroPosterUrl} alt={title} className="h-full w-full object-cover" loading="lazy" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="cp-eyebrow">{eyebrow}</p>
            <h1 className="cp-title-page mt-2">{title}</h1>
            <p className="cp-subtitle mt-2">{summary}</p>
            {heroMeta.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {heroMeta.map((item) => (
                  <span key={item} className="cp-chip cp-chip-soft">{item}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="cp-android-sticky-controls cp-reveal mt-4" style={{ animationDelay: "30ms" }}>
        <div className="cp-detail-section cp-android-discovery-controls p-3">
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

          {suggestions.length > 0 && (
            <div className="cp-android-chip-row mt-3 cp-android-discovery-suggestions">
              {suggestions.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="cp-chip whitespace-nowrap"
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          <div className="mt-3">{controls}</div>
          {activeFilters && <div className="mt-3">{activeFilters}</div>}
        </div>
      </div>

      <div className="cp-catalog-session-card cp-reveal cp-android-discovery-statebar mb-4 mt-4" style={{ animationDelay: "38ms" }}>
        <p className="cp-catalog-session-card__eyebrow">Phiên khám phá hiện tại</p>
        <h3>{sessionTitle}</h3>
        <p>{sessionSummary}</p>
        {sessionChips.length > 0 && (
          <div className="cp-catalog-session-card__chips">
            {sessionChips.map((item) => (
              <span key={item} className="cp-chip">{item}</span>
            ))}
          </div>
        )}
      </div>

      {children}
    </>
  );
}
