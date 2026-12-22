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
 */
export function useExpandedOptionsSheet(mode: ExpandedPlayerMode | null) {
  const [openedIn, setOpenedIn] = useState<ExpandedPlayerMode | null>(null);
  return {
    isOpen: mode !== null && openedIn === mode,
    toggle: () => setOpenedIn((current) => (current === mode ? null : mode)),
    close: () => setOpenedIn(null),
  };
}
