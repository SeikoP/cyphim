/** dismiss: người dùng chủ động đóng; replaced: bị một lớp khác mở đè lên. */
export type OverlayCloseReason = "dismiss" | "replaced";

type CloseOverlay = (reason: OverlayCloseReason) => void;

interface OverlayLayer {
  close: CloseOverlay;
}

const layers: OverlayLayer[] = [];

/** Đóng lớp phủ trên cùng; trả về false khi không có lớp nào đang mở. */
export function closeTopOverlay(): boolean {
  const top = layers[layers.length - 1];
  if (!top) return false;
  top.close("dismiss");
  return true;
}

// Bắt ở pha capture để Esc chỉ đóng lớp phủ, không chạm tới phím tắt của màn hình bên dưới.
function handleEscape(event: KeyboardEvent): void {
  if (event.key !== "Escape" || !closeTopOverlay()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}

/** Đăng ký lớp phủ và đóng những lớp đang mở, để mỗi lúc chỉ có một lớp hiển thị. */
export function openOverlay(close: CloseOverlay): () => void {
  const layer: OverlayLayer = { close };
  const previous = [...layers];
  if (layers.length === 0) window.addEventListener("keydown", handleEscape, true);
  layers.push(layer);
  previous.forEach((item) => item.close("replaced"));

  return () => {
    const index = layers.indexOf(layer);
    if (index === -1) return;
    layers.splice(index, 1);
    if (layers.length === 0) window.removeEventListener("keydown", handleEscape, true);
  };
}
