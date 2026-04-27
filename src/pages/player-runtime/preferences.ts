import type { AutoplayCountdownSeconds, ResumeBehavior } from "../../types/movie";

export function resolveResumeSeed(routeResumeAt: number, resumeBehavior: ResumeBehavior): number {
  if (resumeBehavior === "restart") return 0;
  return routeResumeAt > 0 ? routeResumeAt : 0;
}

export function shouldResolveStoredResume(resumeBehavior: ResumeBehavior): boolean {
  return resumeBehavior !== "restart";
}

export function resolveAutoplayCountdownSeconds(value: number | undefined): AutoplayCountdownSeconds {
  return value === 5 || value === 10 || value === 15 ? value : 15;
}

export function getAutoplayProgressPercent(remainingSeconds: number, totalSeconds: number): number {
  if (!(totalSeconds > 0)) return 0;
  return Math.max(0, Math.min(100, (remainingSeconds / totalSeconds) * 100));
}
