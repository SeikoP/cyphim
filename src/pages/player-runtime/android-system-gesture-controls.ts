export function clampSystemPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

export function resolveAndroidGestureStartVolume(options: {
  appVolumePercent: number;
  systemVolumePercent: number | null;
}): number {
  return clampSystemPercent(options.systemVolumePercent ?? options.appVolumePercent);
}

export function resolveAndroidGestureStartBrightness(options: {
  appBrightnessLevel: number;
  systemBrightnessPercent: number | null;
}): number {
  const fallbackPercent = clampSystemPercent(options.appBrightnessLevel * 100);
  return clampSystemPercent(options.systemBrightnessPercent ?? fallbackPercent) / 100;
}
