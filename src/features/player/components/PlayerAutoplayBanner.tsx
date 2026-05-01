interface PlayerAutoplayBannerProps {
  countdown: number;
  nextEpisodeLabel: string;
  progressPercent: number;
  onCancel: () => void;
}

export function PlayerAutoplayBanner({
  countdown,
  nextEpisodeLabel,
  progressPercent,
  onCancel,
}: PlayerAutoplayBannerProps) {
  if (countdown <= 0) return null;

  return (
    <div className="cp-detail-section p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1">
          <p className="text-sm font-medium text-white">
            Phát tập tiếp theo trong <span className="font-bold text-amber-300">{countdown}</span> giây
          </p>
          <p className="mt-1 text-xs text-slate-400">{nextEpisodeLabel || "Tập tiếp theo"}</p>
        </div>
        <button onClick={onCancel} className="cp-btn cp-btn-ghost text-sm">
          Hủy
        </button>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full border border-white/15 bg-white/10">
        <div className="cp-progress-fill h-full rounded-full transition-all duration-1000" style={{ width: `${progressPercent}%` }} />
      </div>
    </div>
  );
}
