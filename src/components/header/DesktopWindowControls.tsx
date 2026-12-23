import type { PointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  closeAppWindow,
  minimizeAppWindow,
  startResizeDraggingAppWindow,
  toggleMaximizeAppWindow,
  type ResizeDirection,
} from "../../runtime/window-controls";

// Giữ nguyên tên lớp đầy đủ: Tailwind bỏ các lớp trong @layer mà nó không thấy trong mã nguồn.
const WINDOW_BUTTONS = [
  { iconClass: "cp-desktop-window-icon--minimize", label: "Thu nhỏ cửa sổ", title: "Thu nhỏ", run: () => minimizeAppWindow() },
  { iconClass: "cp-desktop-window-icon--maximize", label: "Phóng to hoặc khôi phục cửa sổ", title: "Phóng to hoặc khôi phục", run: () => toggleMaximizeAppWindow() },
  { iconClass: "cp-desktop-window-icon--close", label: "Đóng cửa sổ", title: "Đóng", run: () => closeAppWindow() },
];

const RESIZE_EDGES: Array<{ edgeClass: string; direction: ResizeDirection }> = [
  { edgeClass: "cp-desktop-resize-handle--north", direction: "North" },
  { edgeClass: "cp-desktop-resize-handle--east", direction: "East" },
  { edgeClass: "cp-desktop-resize-handle--south", direction: "South" },
  { edgeClass: "cp-desktop-resize-handle--west", direction: "West" },
  { edgeClass: "cp-desktop-resize-handle--north-east", direction: "NorthEast" },
  { edgeClass: "cp-desktop-resize-handle--north-west", direction: "NorthWest" },
  { edgeClass: "cp-desktop-resize-handle--south-east", direction: "SouthEast" },
  { edgeClass: "cp-desktop-resize-handle--south-west", direction: "SouthWest" },
];

export function DesktopWindowControls() {
  const startResize = (direction: ResizeDirection) => (event: PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    void startResizeDraggingAppWindow(direction);
  };

  return (
    <>
      <div className="cp-desktop-window-controls" aria-label="Điều khiển cửa sổ">
        {WINDOW_BUTTONS.map((item) => (
          <button
            key={item.label}
            type="button"
            className={`cp-desktop-window-control ${item.title === "Đóng" ? "cp-desktop-window-control--close" : ""}`}
            aria-label={item.label}
            title={item.title}
            onClick={() => void item.run()}
          >
            <span className={`cp-desktop-window-icon ${item.iconClass}`} aria-hidden="true" />
          </button>
        ))}
      </div>
      {/* backdrop-filter của header biến header thành khung chứa của position: fixed, nên phải đưa ra body. */}
      {createPortal(
        <div className="cp-desktop-resize-handles" aria-hidden="true">
          {RESIZE_EDGES.map(({ edgeClass, direction }) => (
            <span
              key={direction}
              className={`cp-desktop-resize-handle ${edgeClass}`}
              onPointerDown={startResize(direction)}
            />
          ))}
        </div>,
        document.body
      )}
    </>
  );
}
