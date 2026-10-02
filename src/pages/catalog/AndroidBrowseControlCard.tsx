interface AndroidBrowseControlCardProps {
  listTypeLabel: string;
  movieCount: number;
  page: number;
  totalPages: number;
  activeFilterCount: number;
  onOpenFilters: () => void;
}

export function AndroidBrowseControlCard({
  listTypeLabel, movieCount, page, totalPages, activeFilterCount, onOpenFilters,
}: AndroidBrowseControlCardProps) {
  return (
    <section className="cp-android-browse-control cp-reveal" aria-label="Điều khiển lượt duyệt">
      <div className="cp-android-browse-control__status">
        <div className="cp-android-browse-control__copy">
          <span>{movieCount > 0 ? `${movieCount} phim đã tải · ${listTypeLabel}` : listTypeLabel}</span>
          <strong>{page < totalPages ? `Đã tải tới trang ${page} / ${totalPages}` : "Đã tải hết kết quả"}</strong>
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
        </div>
      </div>
    </section>
  );
}
