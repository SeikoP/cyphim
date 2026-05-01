export {
  findEpisodeInServer,
  isPlayableEpisode,
  normalizeAvailableServers,
  pickEpisodeForServer,
  resolveServerSelection,
} from "../domain/media/playback-sources";
export type { PlayerServer, ResolveServerSelectionOptions } from "../domain/media/playback-sources";

export type FullscreenRequestResult = "element" | "video" | null;

export type FullscreenElementLike = {
  requestFullscreen?: () => Promise<void> | void;
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export type FullscreenVideoLike = {
  webkitEnterFullscreen?: () => void;
};

export function shouldApplyResolvedResume(options: {
  candidateResumeTime: number;
  currentPlaybackTime: number;
  latestKnownProgressTime: number;
}): boolean {
  const candidate = Number.isFinite(options.candidateResumeTime) ? options.candidateResumeTime : 0;
  if (!(candidate > 0)) return false;

  const currentPlayback = Number.isFinite(options.currentPlaybackTime) ? options.currentPlaybackTime : 0;
  const latestKnown = Number.isFinite(options.latestKnownProgressTime) ? options.latestKnownProgressTime : 0;
  const sessionProgress = Math.max(currentPlayback, latestKnown);

  // Chỉ áp resume khi player chưa thực sự bắt đầu phiên xem hiện tại.
  if (sessionProgress >= 3) return false;

  return true;
}

export function shouldRetryPendingResume(options: {
  candidateResumeTime: number;
  currentPlaybackTime: number;
  duration: number;
}): boolean {
  const candidate = Number.isFinite(options.candidateResumeTime) ? options.candidateResumeTime : 0;
  const duration = Number.isFinite(options.duration) ? options.duration : 0;
  if (!(candidate > 0) || !(duration > 0)) return false;

  const safeTarget = Math.min(candidate, Math.max(0, duration - 2));
  if (!(safeTarget > 0)) return false;

  const currentPlayback = Number.isFinite(options.currentPlaybackTime) ? options.currentPlaybackTime : 0;
  return currentPlayback < safeTarget - 1.5;
}

export async function tryEnterPlayerFullscreen(options: {
  element: FullscreenElementLike | null;
  video: FullscreenVideoLike | null;
  allowVideoFallback: boolean;
}): Promise<FullscreenRequestResult> {
  const { element, video, allowVideoFallback } = options;

  const requestFullscreen =
    element?.requestFullscreen ||
    element?.webkitRequestFullscreen;

  if (requestFullscreen) {
    try {
      await Promise.resolve(requestFullscreen.call(element));
      return "element";
    } catch {
      // Fall through to video fullscreen fallback when available.
    }
  }

  if (!allowVideoFallback || !video?.webkitEnterFullscreen) {
    return null;
  }

  try {
    video.webkitEnterFullscreen();
    return "video";
  } catch {
    return null;
  }
}
