interface HistoryBatchControlsProps {
  hiddenCount: number;
  visibleCount: number;
  batchSize: number;
  onShowMore: () => void;
  onCollapse: () => void;
}

export function HistoryBatchControls({
  hiddenCount,
  visibleCount,
  batchSize,
  onShowMore,
  onCollapse,
}: HistoryBatchControlsProps) {
  if (hiddenCount <= 0 && visibleCount <= batchSize) return null;

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {hiddenCount > 0 && (
        <button type="button" onClick={onShowMore} className="cp-btn cp-btn-secondary text-xs">
          Hiển thị thêm {Math.min(batchSize, hiddenCount)} tập
        </button>
      )}
      {visibleCount > batchSize && (
        <button type="button" onClick={onCollapse} className="cp-btn cp-btn-ghost text-xs">
          Thu gọn danh sách
        </button>
      )}
    </div>
  );
}
