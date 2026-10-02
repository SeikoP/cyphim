import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

interface AndroidBottomSheetProps {
  title: string;
  eyebrow?: string;
  ariaLabel: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function AndroidBottomSheet({
  title,
  eyebrow = "Android flow",
  ariaLabel,
  children,
  footer,
  onClose,
}: AndroidBottomSheetProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const firstFocusable = dialog?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    (firstFocusable || dialog)?.focus();

    return () => {
      previousFocus?.focus();
    };
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;

    const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []);
    if (focusable.length === 0) {
      event.preventDefault();
      dialogRef.current?.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="cp-android-sheet-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className="cp-android-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        onKeyDown={onKeyDown}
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
