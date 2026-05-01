import type { ReactNode } from "react";

interface AndroidBottomSheetProps {
  title: string;
  eyebrow?: string;
  ariaLabel: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
}

export function AndroidBottomSheet({
  title,
  eyebrow = "Android flow",
  ariaLabel,
  children,
  footer,
  onClose,
}: AndroidBottomSheetProps) {
  return (
    <div className="cp-android-sheet-backdrop" role="presentation" onClick={onClose}>
      <div
        className="cp-android-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cp-android-sheet__grip" aria-hidden="true" />
        <div className="cp-android-sheet__head">
          <div>
            <p className="cp-eyebrow">{eyebrow}</p>
            <h2 className="cp-android-sheet__title">{title}</h2>
          </div>
          <button type="button" onClick={onClose} className="cp-notification-close" aria-label={`Đóng ${ariaLabel}`}>
            ×
          </button>
        </div>
        <div className="cp-android-sheet__body">{children}</div>
        {footer ? <div className="cp-android-sheet__footer">{footer}</div> : null}
      </div>
    </div>
  );
}
