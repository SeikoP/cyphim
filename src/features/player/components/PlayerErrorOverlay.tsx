import { Link } from "react-router-dom";

interface PlayerErrorOverlayProps {
  detail: string;
  detailHref: string;
  onRetry: () => void;
}

export function PlayerErrorOverlay({ detail, detailHref, onRetry }: PlayerErrorOverlayProps) {
  return (
    <div className="cp-player-error-overlay" role="alert">
      <div className="cp-player-error-card">
        <p className="cp-player-error-title">Không phát được video</p>
        <p className="cp-player-error-detail">{detail}</p>
        <div className="cp-player-error-actions">
          <button type="button" className="cp-btn cp-btn-primary text-xs" onClick={onRetry}>
            Thử lại
          </button>
          <Link to={detailHref} className="cp-btn cp-btn-ghost text-xs">
            Đổi server
          </Link>
        </div>
      </div>
    </div>
  );
}
