import type { PlaybackPlatformProfile } from "./types";

export function getPlaybackPlatformProfile(isAndroidCompact: boolean): PlaybackPlatformProfile {
  if (isAndroidCompact) {
    return {
      platformTarget: "android",
      startupTimeoutMs: 15000,
      startupRetryIntervalMs: 220,
      startupRetryAttempts: 24,
      autoHideDelayMs: 3000,
      defaultAspectMode: "contain",
      fullscreenAspectModeLandscape: "contain",
      fullscreenAspectModePortrait: "contain",
      initialSidebarOpen: false,
      theaterModeDefault: true,
      allowVideoFullscreenFallback: true,
      compactUi: true,
      showCenterTransportWhilePlaying: false,
    };
  }

  return {
    platformTarget: "desktop",
    startupTimeoutMs: 12000,
    startupRetryIntervalMs: 180,
    startupRetryAttempts: 18,
    autoHideDelayMs: 1200,
    defaultAspectMode: "contain",
    fullscreenAspectModeLandscape: "contain",
    fullscreenAspectModePortrait: "contain",
    initialSidebarOpen: true,
    theaterModeDefault: false,
    allowVideoFullscreenFallback: true,
    compactUi: false,
    showCenterTransportWhilePlaying: true,
  };
}
