import { getCurrentWindow } from "@tauri-apps/api/window";

export type ResizeDirection =
  | "East"
  | "North"
  | "NorthEast"
  | "NorthWest"
  | "South"
  | "SouthEast"
  | "SouthWest"
  | "West";

function canUseTauriWindow(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function minimizeAppWindow(): Promise<void> {
  if (!canUseTauriWindow()) return;
  await getCurrentWindow().minimize();
}

export async function toggleMaximizeAppWindow(): Promise<void> {
  if (!canUseTauriWindow()) return;
  await getCurrentWindow().toggleMaximize();
}

export async function closeAppWindow(): Promise<void> {
  if (!canUseTauriWindow()) return;
  await getCurrentWindow().close();
}

export async function startDraggingAppWindow(): Promise<void> {
  if (!canUseTauriWindow()) return;
  await getCurrentWindow().startDragging();
}

export async function startResizeDraggingAppWindow(direction: ResizeDirection): Promise<void> {
  if (!canUseTauriWindow()) return;
  await getCurrentWindow().startResizeDragging(direction);
}
