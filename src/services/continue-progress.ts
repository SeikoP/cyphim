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

/** "còn 28 phút", "đã xem xong", hoặc rỗng khi chưa biết thời lượng. */
export function getContinueRemainingLabel(
  item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime" | "duration" | "completedAt">
): string {
  if (isContinueCompleted(item)) return "đã xem xong";
  const duration = safeProgressNumber(item.duration);
  if (duration <= 0) return "";
  const minutes = Math.max(1, Math.ceil((duration - getContinueResumeTime(item)) / 60));
  if (minutes < 60) return `còn ${minutes} phút`;
  const rest = minutes % 60;
  return `còn ${Math.floor(minutes / 60)} giờ${rest > 0 ? ` ${rest} phút` : ""}`;
}
