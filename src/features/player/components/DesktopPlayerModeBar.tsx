import { Link } from "react-router-dom";

interface DesktopPlayerModeBarProps {
  detailHref: string;
  optionsOpen: boolean;
  isFullscreen: boolean;
  isLightsOff: boolean;
  onToggleOptions: () => void;
  onExitMode: () => void;
}

/** Nút tối thiểu khi player đang mở rộng mà nguồn embed không dùng được lớp điều khiển của app. */
export function DesktopPlayerModeBar({
  detailHref,
  optionsOpen,
  isFullscreen,
  isLightsOff,
  onToggleOptions,
  onExitMode,
}: DesktopPlayerModeBarProps) {
  const exitLabel = isFullscreen ? "Thoát toàn màn hình" : isLightsOff ? "Bật đèn" : "Thu nhỏ player";
  const optionsLabel = optionsOpen ? "Ẩn danh sách tập" : "Danh sách tập";
  return (
    <div className="cp-player-mode-bar" role="group" aria-label="Điều khiển chế độ xem">
      {!isFullscreen && (
        <Link to={detailHref} className="cp-btn cp-btn-ghost" aria-label="Quay lại phim">
          Quay lại
        </Link>
      )}
      <button
        type="button"
        onClick={onToggleOptions}
        className="cp-btn cp-btn-ghost"
        aria-label={optionsLabel}
        aria-expanded={optionsOpen}
        title={optionsLabel}
      >
        Tập
      </button>
      <button type="button" onClick={onExitMode} className="cp-btn cp-btn-ghost" aria-label={exitLabel} title={exitLabel}>
        {isLightsOff && !isFullscreen ? "Bật đèn" : "Thu nhỏ"}
      </button>
    </div>
  );
}
