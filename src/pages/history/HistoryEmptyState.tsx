export function HistoryEmptyState() {
  return (
    <div className="cp-panel cp-reveal flex flex-col items-center gap-3 px-5 py-14 text-center" style={{ animationDelay: "80ms" }}>
      <span className="text-4xl" aria-hidden="true">📭</span>
      <p className="text-sm font-semibold text-white">Chưa có lịch sử xem</p>
      <p className="cp-subtitle max-w-xs">Hãy mở một tập phim để bắt đầu lưu tiến trình tự động.</p>
    </div>
  );
}
