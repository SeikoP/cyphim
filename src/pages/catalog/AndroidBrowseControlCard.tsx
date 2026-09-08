interface AndroidBrowseControlCardProps {
  listTypeLabel: string;
  movieCount: number;
  page: number;
  totalPages: number;
  activeFilterCount: number;
  onOpenFilters: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
}

export function AndroidBrowseControlCard({
  listTypeLabel, movieCount, page, totalPages, activeFilterCount,
  onOpenFilters, onPreviousPage, onNextPage,
}: AndroidBrowseControlCardProps) {
  return (
    <section className="cp-android-browse-control cp-reveal" aria-label="Điều khiển lượt duyệt">
      <div className="cp-android-browse-control__status">
        <div className="cp-android-browse-control__copy">
          <span>{movieCount > 0 ? `${movieCount} phim · ${listTypeLabel}` : listTypeLabel}</span>
          <strong>Trang {page} / {totalPages}</strong>
        </div>
        <div className="cp-android-browse-control__actions">
          <button type="button" onClick={onOpenFilters} className="cp-android-browse-control__filter" aria-label="Bộ lọc">
            <svg className="cp-android-browse-control__filter__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 6h16" />
              <path d="M7 12h10" />
              <path d="M10 18h4" />
            </svg>
            <span>Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
          </button>
          <div className="cp-android-browse-control__mini" aria-label="Chuyển trang">
            <button type="button" disabled={page <= 1} onClick={onPreviousPage} className="cp-android-mini-page" aria-label="Trang trước">
              <svg className="cp-android-mini-page__icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <span className="cp-android-mini-page__page">{page}</span>
            <button type="button" disabled={page >= totalPages} onClick={onNextPage} className="cp-android-mini-page" aria-label="Trang sau">
              <svg className="cp-android-mini-page__icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}