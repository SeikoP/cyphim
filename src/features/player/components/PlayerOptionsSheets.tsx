import type { ReactNode } from "react";
import { useOverlayLayer } from "../../../contexts/use-overlay-layer";
import { formatEpisodeLabel } from "../../../services/text";

interface CompactPlayerOptionsSheetProps {
  isFullscreen: boolean;
  episodeName: string;
  children: ReactNode;
  onClose: () => void;
}

interface DesktopPlayerOptionsSheetProps {
  episodeName: string;
  children: ReactNode;
  onClose: () => void;
}

export function CompactPlayerOptionsSheet({
  isFullscreen,
  episodeName,
  children,
  onClose,
}: CompactPlayerOptionsSheetProps) {
  useOverlayLayer(true, onClose);
  return (
    <div className={`cp-mobile-sheet-backdrop ${isFullscreen ? "cp-mobile-sheet-backdrop-player" : ""}`} role="presentation" onClick={onClose}>
      <aside
        className={`cp-mobile-player-sheet ${isFullscreen ? "cp-mobile-player-sheet-fullscreen" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Tùy chọn phát"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cp-mobile-player-sheet__header">
          <h2 className="cp-mobile-player-sheet__eyebrow">Tùy chọn phát · {formatEpisodeLabel(episodeName)}</h2>
          <button type="button" onClick={onClose} className="cp-player-icon cp-player-icon--sheet-close" aria-label="Đóng tùy chọn phát">
            ×
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export function DesktopPlayerOptionsSheet({
  episodeName,
  children,
  onClose,
}: DesktopPlayerOptionsSheetProps) {
  useOverlayLayer(true, onClose);
  return (
    <div className="cp-player-desktop-sheet-backdrop" role="presentation" onClick={onClose}>
      <aside
        className="cp-player-desktop-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Tùy chọn phát"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Tùy chọn phát</p>
            <h2 className="text-base font-semibold text-white">{formatEpisodeLabel(episodeName)}</h2>
          </div>
          <button type="button" onClick={onClose} className="cp-player-icon" aria-label="Đóng tùy chọn phát">
            ×
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}
