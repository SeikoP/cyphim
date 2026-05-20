import { getCurrentWindow } from "@tauri-apps/api/window";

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
