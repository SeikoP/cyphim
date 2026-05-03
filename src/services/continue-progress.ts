import type { ContinueWatchingItem } from "./library";

export const CONTINUE_NEAR_END_THRESHOLD_SECONDS = 15;

function safeProgressNumber(value: number | undefined): number {
  return Number.isFinite(value) ? Math.max(0, value || 0) : 0;
}

export function getContinueResumeTime(item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime">): number {
  return Math.max(safeProgressNumber(item.currentTime), safeProgressNumber(item.resumeTime));
}

export function isContinueNearEnd(item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime" | "duration">): boolean {
  const duration = safeProgressNumber(item.duration);
  if (duration <= 0) return false;
  return duration - getContinueResumeTime(item) <= CONTINUE_NEAR_END_THRESHOLD_SECONDS;
}

export function isContinueCompleted(
  item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime" | "duration" | "completedAt">
): boolean {
  return Boolean(item.completedAt) || isContinueNearEnd(item);
}

export function getContinueProgressPercent(
  item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime" | "duration" | "completedAt">
): number | null {
  if (isContinueCompleted(item)) return 100;
  const duration = safeProgressNumber(item.duration);
  if (duration <= 0) return null;
  return Math.min(100, Math.max(0, (getContinueResumeTime(item) / duration) * 100));
}
