interface AndroidBrowseControlCardProps {
  listTypeLabel: string;
  movieCount: number;
  page: number;
  totalPages: number;
  summary: string;
  activeFilterCount: number;
  onOpenFilters: () => void;
  onPreviousPage: () => void;
  onNextPage: () => void;
}

export function AndroidBrowseControlCard({
  listTypeLabel, movieCount, page, totalPages, summary, activeFilterCount,
  onOpenFilters, onPreviousPage, onNextPage,
}: AndroidBrowseControlCardProps) {
  return (
    <section className="cp-android-browse-control cp-reveal" aria-label="Điều khiển lượt duyệt">
      <div className="cp-android-browse-control__top">
        <div className="cp-android-browse-control__copy">
          <span>{listTypeLabel}</span>
          <strong>Trang {page}/{totalPages}</strong>
          <p>{movieCount > 0 ? `${movieCount} phim · ${summary}` : "Sẵn sàng tải lượt duyệt"}</p>
        </div>
        <button type="button" onClick={onOpenFilters} className="cp-btn cp-btn-primary cp-android-gallery-filter-button">
          Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
        </button>
      </div>
      <div className="cp-android-browse-control__pager" aria-label="Chuyển trang">
        <button type="button" disabled={page <= 1} onClick={onPreviousPage} className="cp-android-page-button" aria-label="Trang trước">
          Trước
        </button>
        <button type="button" disabled={page >= totalPages} onClick={onNextPage} className="cp-android-page-button cp-android-page-button--next" aria-label="Trang sau">
          Sau
        </button>
      </div>
    </section>
  );
}
