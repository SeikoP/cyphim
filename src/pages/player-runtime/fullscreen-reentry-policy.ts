export function shouldDelayFullscreenReentryConfirmation(options: {
  isAndroidCompact: boolean;
  isTargetStillFullscreen: boolean;
}): boolean {
  return options.isAndroidCompact && options.isTargetStillFullscreen;
}
