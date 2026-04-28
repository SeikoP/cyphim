type RouteRecoveryPanelProps = {
  message: string;
  onRetry: () => void;
  onGoHome: () => void;
};

export function RouteRecoveryPanel(props: RouteRecoveryPanelProps) {
  const { message, onRetry, onGoHome } = props;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8">
      <div className="cp-detail-section p-5 sm:p-6">
        <p className="cp-eyebrow">Khôi phục màn hình</p>
        <h1 className="cp-title-page mt-2">Màn này vừa gặp lỗi runtime</h1>
        <p className="cp-subtitle mt-2">
          Ứng dụng vẫn đang hoạt động. Bạn có thể thử tải lại riêng màn hiện tại thay vì reset toàn bộ app.
        </p>
        <p className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-300">
          {message}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={onRetry} className="cp-btn cp-btn-primary">
            Thử lại màn này
          </button>
          <button type="button" onClick={onGoHome} className="cp-btn cp-btn-ghost">
            Về trang chủ
          </button>
        </div>
      </div>
    </div>
  );
}
