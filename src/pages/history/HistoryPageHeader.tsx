interface HistoryPageHeaderProps {
  syncLabel: string;
  syncTone: string;
  lastSyncLabel: string;
  lastError: string;
  showStats: boolean;
  movieCount: number;
  episodeCount: number;
  trackingCount: number;
}

export function HistoryPageHeader({
  syncLabel,
  syncTone,
  lastSyncLabel,
  lastError,
  showStats,
  movieCount,
  episodeCount,
  trackingCount,
}: HistoryPageHeaderProps) {
  return (
    <div className="cp-detail-section cp-reveal mb-6 p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="cp-eyebrow">Theo dõi tiến trình</p>
          <h1 className="cp-title-page">Lịch sử xem</h1>
          <p className="cp-subtitle mt-1">Mỗi bộ phim là một hồ sơ riêng để xem tiếp, nhảy sang tập kế hoặc chọn lại đúng tập bạn muốn.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className={`cp-history-sync-badge cp-history-sync-badge--${syncTone}`}>{syncLabel}</span>
            {lastSyncLabel && <span className="text-[11px] text-slate-500">Lần gần nhất {lastSyncLabel}</span>}
            {lastError && <span className="text-[11px] text-red-300">{lastError}</span>}
          </div>
        </div>
        {showStats && (
          <div className="cp-stat-grid w-full sm:w-auto sm:min-w-[360px]">
            <article className="cp-stat-card">
              <p className="cp-stat-label">Bộ phim</p>
              <p className="cp-stat-value">{movieCount}</p>
            </article>
            <article className="cp-stat-card">
              <p className="cp-stat-label">Tập đã lưu</p>
              <p className="cp-stat-value">{episodeCount}</p>
            </article>
            <article className="cp-stat-card">
              <p className="cp-stat-label">Đang theo dõi</p>
              <p className="cp-stat-value">{trackingCount}</p>
            </article>
          </div>
        )}
      </div>
    </div>
  );
}
