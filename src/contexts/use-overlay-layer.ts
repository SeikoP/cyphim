import { useLayoutEffect, useRef } from "react";
import { openOverlay, type OverlayCloseReason } from "../lib/overlay-stack";

/** Dùng layout effect để lớp phủ đã đăng ký ngay khi hiện ra, trước mọi phím Esc hay nút back. */
export function useOverlayLayer(open: boolean, onClose: (reason: OverlayCloseReason) => void): void {
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  useLayoutEffect(() => {
    if (!open) return;
    return openOverlay((reason) => closeRef.current(reason));
  }, [open]);
}
