export function shouldDelayFullscreenReentryConfirmation(options: {
  isAndroidCompact: boolean;
  isTargetStillFullscreen: boolean;
}): boolean {
  return options.isAndroidCompact && options.isTargetStillFullscreen;
}

export function shouldPreserveAndroidFullscreenOnReentryExit(options: {
  isAndroidCompact: boolean;
  isReentryPending: boolean;
  hasPostExitOrientation: boolean;
}): boolean {
  return options.isAndroidCompact && options.isReentryPending && !options.hasPostExitOrientation;
}
