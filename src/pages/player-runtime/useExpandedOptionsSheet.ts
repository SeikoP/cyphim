import { useState } from "react";

export type ExpandedPlayerMode = "theater" | "lights-off" | "fullscreen";

interface ExpandedPlayerFlags {
  isAndroidCompact: boolean;
  isFullscreen: boolean;
  isLightsOff: boolean;
  isTheaterMode: boolean;
}

export function getExpandedPlayerMode(flags: ExpandedPlayerFlags): ExpandedPlayerMode | null {
  if (flags.isAndroidCompact) return null;
  if (flags.isFullscreen) return "fullscreen";
  if (flags.isLightsOff) return "lights-off";
  return flags.isTheaterMode ? "theater" : null;
}

/**
 * Danh sách tập khi player desktop đang mở rộng. Tách khỏi sidebar thường (mặc định mở),
 * nếu không thì vừa mở rộng hoặc sang tập mới là danh sách đã che mất video.
 * Đổi chế độ hoặc đổi tập thì danh sách tự đóng.
 */
export function useExpandedOptionsSheet(mode: ExpandedPlayerMode | null, episodeId: string) {
  const [openedIn, setOpenedIn] = useState<string | null>(null);
  const context = mode && `${mode}:${episodeId}`;
  return {
    isOpen: context !== null && openedIn === context,
    toggle: () => setOpenedIn((current) => (current === context ? null : context)),
    close: () => setOpenedIn(null),
  };
}
