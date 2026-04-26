import type { PlaybackPlatformProfile } from "./types";

export function getPlaybackPlatformProfile(isAndroidCompact: boolean): PlaybackPlatformProfile {
  if (isAndroidCompact) {
    return {
      startupTimeoutMs: 4000,
      startupRetryIntervalMs: 220,
      startupRetryAttempts: 24,
      autoHideDelayMs: 2600,
      defaultAspectMode: "contain",
      fullscreenAspectMode: "cover",
      initialSidebarOpen: false,
      theaterModeDefault: true,
      allowVideoFullscreenFallback: true,
      compactUi: true,
    };
  }

  return {
    startupTimeoutMs: 3000,
    startupRetryIntervalMs: 180,
    startupRetryAttempts: 18,
    autoHideDelayMs: 2600,
    defaultAspectMode: "contain",
    fullscreenAspectMode: "contain",
    initialSidebarOpen: true,
    theaterModeDefault: false,
    allowVideoFullscreenFallback: true,
    compactUi: false,
  };
}
