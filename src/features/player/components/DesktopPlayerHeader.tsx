import { Link } from "react-router-dom";
import { formatEpisodeLabel } from "../../../services/text";

interface DesktopPlayerHeaderProps {
  episodeName: string;
  detailHref: string;
  resolvedServerName: string;
  currentSourceLabel: string;
  currentQualityLabel: string;
  progressPercent: number;
  downloadMessage: string;
  embedResumeMessage: string;
  downloadBusy: boolean;
  canDownloadCurrentEpisode: boolean;
  canOpenCurrentOfflineItem: boolean;
  needsCurrentOfflineRemux: boolean;
  sidebarOpen: boolean;
  onDownloadCurrentEpisode: () => void;
  onOpenDownloadedEpisode: () => void;
  onToggleSidebar: () => void;
}

export function DesktopPlayerHeader({
  episodeName,
  detailHref,
  resolvedServerName,
  currentSourceLabel,
  currentQualityLabel,
  progressPercent,
  downloadMessage,
  embedResumeMessage,
  downloadBusy,
  canDownloadCurrentEpisode,
  canOpenCurrentOfflineItem,
  needsCurrentOfflineRemux,
  sidebarOpen,
  onDownloadCurrentEpisode,
  onOpenDownloadedEpisode,
  onToggleSidebar,
}: DesktopPlayerHeaderProps) {
  return (
    <>
      <div className="cp-detail-section cp-reveal p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="cp-eyebrow">Player</p>
            <h1 className="cp-title-page mt-2">Đang xem: {formatEpisodeLabel(episodeName)}</h1>
            <p className="cp-subtitle mt-2">Player dark-only, runtime playback thống nhất cho desktop lẫn Android compact.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {resolvedServerName && <span className="cp-chip">Server: {resolvedServerName}</span>}
            <span className="cp-chip">Nguồn phát: {currentSourceLabel}</span>
            <span className="cp-chip">Chất lượng: {currentQualityLabel}</span>
            <span className="cp-chip">Tiến trình: {Math.floor(progressPercent)}%</span>
          </div>
        </div>
        {downloadMessage && (
          <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
            {downloadMessage}
          </p>
        )}
        {embedResumeMessage && (
          <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
            {embedResumeMessage}
          </p>
        )}
      </div>

      <div className="cp-reveal flex flex-wrap items-center gap-2 text-xs" style={{ animationDelay: "45ms" }}>
        <Link to={detailHref} className="cp-btn cp-btn-ghost">
          Quay lại chi tiết phim
        </Link>
        <Link to="/" className="cp-btn cp-btn-ghost">
          Về trang chủ
        </Link>
        <button
          type="button"
          onClick={onDownloadCurrentEpisode}
          disabled={!canDownloadCurrentEpisode || downloadBusy}
          className="cp-btn cp-btn-secondary"
        >
          {downloadBusy ? "Đang chuẩn bị tải..." : "Tải tập đang phát"}
        </button>
        {canOpenCurrentOfflineItem && (
          <button
            type="button"
            onClick={onOpenDownloadedEpisode}
            disabled={downloadBusy}
            className="cp-btn cp-btn-secondary"
          >
            {downloadBusy ? "Đang mở..." : "Mở file đã tải"}
          </button>
        )}
        {needsCurrentOfflineRemux && (
          <button
            type="button"
            onClick={onDownloadCurrentEpisode}
            disabled={downloadBusy || !canDownloadCurrentEpisode}
            className="cp-btn cp-btn-secondary"
          >
            {downloadBusy ? "Đang tải lại..." : "Tải lại để remux"}
          </button>
        )}
        <button type="button" onClick={onToggleSidebar} className="cp-btn cp-btn-ghost">
          {sidebarOpen ? "Ẩn danh sách tập" : "Mở danh sách tập"}
        </button>
      </div>
    </>
  );
}
