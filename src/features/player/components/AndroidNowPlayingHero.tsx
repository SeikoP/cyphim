import { Link } from "react-router-dom";
import { formatEpisodeLabel } from "../../../services/text";
import { IconDownload } from "./PlayerIcons";

interface AndroidNowPlayingHeroProps {
  posterUrl: string;
  movieTitle: string;
  episodeName: string;
  detailHref: string;
  infoChips: string[];
  progressPercent: number;
  nextEpisodeLabel: string;
  autoplayCountdown: number;
  downloadBusy: boolean;
  currentOfflineCompleted: boolean;
  canOpenCurrentOfflineItem: boolean;
  canDownloadCurrentEpisode: boolean;
  onOpenDownloadedEpisode: () => void;
  onDownloadCurrentEpisode: () => void;
}

export function AndroidNowPlayingHero({
  posterUrl,
  movieTitle,
  episodeName,
  detailHref,
  infoChips,
  progressPercent,
  nextEpisodeLabel,
  autoplayCountdown,
  downloadBusy,
  currentOfflineCompleted,
  canOpenCurrentOfflineItem,
  canDownloadCurrentEpisode,
  onOpenDownloadedEpisode,
  onDownloadCurrentEpisode,
}: AndroidNowPlayingHeroProps) {
  const canUseDownloadAction = canOpenCurrentOfflineItem || canDownloadCurrentEpisode;
  const downloadLabel = canOpenCurrentOfflineItem
    ? (downloadBusy ? "Đang mở" : "Mở file")
    : currentOfflineCompleted
      ? "Đã tải"
      : downloadBusy
        ? "Đang tải"
        : "Tải";
  const handleDownloadAction = () => {
    if (canOpenCurrentOfflineItem) {
      onOpenDownloadedEpisode();
      return;
    }
    if (canDownloadCurrentEpisode) {
      onDownloadCurrentEpisode();
    }
  };

  return (
    <div className="cp-reveal" style={{ animationDelay: "35ms" }}>
      <div className="relative min-h-[12rem] overflow-hidden rounded-[1.6rem] border border-white/8 bg-[#131926]">
        {posterUrl ? (
          <img src={posterUrl} alt={movieTitle} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-[#1b2130] text-[10px] text-slate-500">CyPhim</div>
        )}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,6,10,0.12)_0%,rgba(4,6,10,0.38)_34%,rgba(4,6,10,0.84)_72%,rgba(4,6,10,0.96)_100%)]" />
        <p className="cp-eyebrow absolute left-4 top-4 z-10 max-w-[52%] text-[11px] text-amber-200/90">Now Playing</p>
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadAction}
            disabled={!canUseDownloadAction || downloadBusy}
            className="cp-now-playing-action"
            aria-label={canOpenCurrentOfflineItem ? "Mở file đã tải" : "Tải tập hiện tại"}
          >
            <IconDownload className="cp-player-svg-icon cp-player-svg-icon--sm" />
            <span>{downloadLabel}</span>
          </button>
          <Link
            to={detailHref}
            className="cp-now-playing-action"
            aria-label="Quay lại chi tiết phim"
          >
            Chi tiết
          </Link>
        </div>
        <div className="relative flex min-h-[12rem] flex-col justify-end p-4">
          <h1 className="line-clamp-2 max-w-[82%] text-xl font-semibold text-amber-100">{movieTitle}</h1>
          <p className="mt-1 text-sm font-medium text-slate-200">{formatEpisodeLabel(episodeName)}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {infoChips.slice(0, 3).map((chip) => (
              <span key={chip} className="cp-chip cp-chip--overlay">{chip}</span>
            ))}
            {progressPercent >= 1 && <span className="cp-chip cp-chip--overlay">{Math.floor(progressPercent)}%</span>}
          </div>
          {nextEpisodeLabel && (
            <p className="mt-2 line-clamp-1 text-[11px] text-amber-200/90">
              {autoplayCountdown > 0 ? `Tiếp theo ${autoplayCountdown}s: ${nextEpisodeLabel}` : `Tiếp theo: ${nextEpisodeLabel}`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
