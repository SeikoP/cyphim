import { formatDuration } from "../../../domain/playback/time";
import { formatEpisodeLabel } from "../../../services/text";

interface AndroidEmbedOverlayProps {
  controlsVisible: boolean;
  episodeName: string;
  isFullscreen: boolean;
  hasCompactOptionsSheet: boolean;
  compactOptionsLabel: string;
  showEmbedResumeHint: boolean;
  rememberedEmbedResumeTime: number;
  onToggleFullscreen: () => void;
  onOpenSidebarSheet: () => void;
  onSetEmbedResumeMessage: (message: string) => void;
  onDismissEmbedResumeHint: () => void;
}

export function AndroidEmbedOverlay({
  controlsVisible,
  episodeName,
  isFullscreen,
  hasCompactOptionsSheet,
  compactOptionsLabel,
  showEmbedResumeHint,
  rememberedEmbedResumeTime,
  onToggleFullscreen,
  onOpenSidebarSheet,
  onSetEmbedResumeMessage,
  onDismissEmbedResumeHint,
}: AndroidEmbedOverlayProps) {
  const copyResumeTimestamp = () => {
    const timestamp = formatDuration(rememberedEmbedResumeTime);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(timestamp)
        .then(() => onSetEmbedResumeMessage(`Đã sao chép mốc ${timestamp}. Bạn có thể dán hoặc đối chiếu để tua tay trong player nhúng.`))
        .catch(() => onSetEmbedResumeMessage(`Mốc xem lại: ${timestamp}. Hãy tua tay tới mốc này trong player nhúng.`));
      return;
    }
    onSetEmbedResumeMessage(`Mốc xem lại: ${timestamp}. Hãy tua tay tới mốc này trong player nhúng.`);
  };

  return (
    <div className={`pointer-events-none absolute inset-x-0 top-0 z-10 p-3 transition-opacity ${controlsVisible ? "opacity-100" : "opacity-0"}`}>
      <div className="rounded-2xl bg-black/45 px-3 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-200">
            <p className="font-semibold text-white">{formatEpisodeLabel(episodeName)}</p>
            <p>Nguồn embed phát cơ bản trong app.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onToggleFullscreen} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
              {isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            </button>
            {isFullscreen && hasCompactOptionsSheet && (
              <button type="button" onClick={onOpenSidebarSheet} className="cp-btn cp-btn-ghost pointer-events-auto text-xs">
                {compactOptionsLabel}
              </button>
            )}
          </div>
        </div>
        {showEmbedResumeHint && (
          <div className="pointer-events-auto mt-2 rounded-lg border border-amber-400/20 bg-amber-400/10 px-2.5 py-2 text-left">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-200">Mốc xem lại</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className="rounded-full border border-amber-300/25 bg-black/25 px-2.5 py-0.5 text-[13px] font-bold text-white">
                {formatDuration(rememberedEmbedResumeTime)}
              </span>
              <button
                type="button"
                onClick={copyResumeTimestamp}
                className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
              >
                Sao chép mốc
              </button>
              <button
                type="button"
                onClick={onDismissEmbedResumeHint}
                className="cp-btn cp-btn-ghost px-2 py-0.5 text-[10px]"
              >
                Ẩn
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-4 text-amber-50/85">
              Hãy tua tay trong player nhúng tới mốc này.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
