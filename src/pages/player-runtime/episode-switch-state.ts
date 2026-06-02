import type { FullscreenOrientationMode, PlaybackRuntimeState, PlayerAspectMode } from "./types";

interface PlaybackSwitchSessionPatchOptions {
  shouldKeepFullscreen: boolean;
  fullscreenOrientationMode: FullscreenOrientationMode;
  fullscreenAspectModeLandscape: PlayerAspectMode;
  fullscreenAspectModePortrait: PlayerAspectMode;
}

export function buildPlaybackSwitchSessionPatch(
  options: PlaybackSwitchSessionPatchOptions
): Partial<PlaybackRuntimeState> {
  const basePatch: Partial<PlaybackRuntimeState> = {
    controlsVisible: !options.shouldKeepFullscreen,
    sidebarOpen: false,
    isCompactControlMenuOpen: false,
    startupIssue: null,
    playerError: null,
  };

  if (!options.shouldKeepFullscreen) {
    return basePatch;
  }

  return {
    ...basePatch,
    isFullscreen: true,
    fullscreenOrientationMode: options.fullscreenOrientationMode,
    playerAspectMode: options.fullscreenOrientationMode === "portrait"
      ? options.fullscreenAspectModePortrait
      : options.fullscreenAspectModeLandscape,
  };
}
