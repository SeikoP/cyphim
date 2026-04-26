import { decodeUnicode } from "../services/api";
import type { EpisodeItem, MovieDetail } from "../types/movie";

export interface PlayerServer {
  name: string;
  items: EpisodeItem[];
}

interface ResolveServerSelectionOptions {
  preferredServerName?: string;
  episodeName: string;
  episodeSlug?: string;
  requirePlayable?: boolean;
  fallbackToFirstPlayable?: boolean;
}

export type FullscreenRequestResult = "element" | "video" | null;

export type FullscreenElementLike = {
  requestFullscreen?: () => Promise<void> | void;
  webkitRequestFullscreen?: () => Promise<void> | void;
};

export type FullscreenVideoLike = {
  webkitEnterFullscreen?: () => void;
};

export function isPlayableEpisode(episode: EpisodeItem): boolean {
  return Boolean(episode.link_embed || episode.link_m3u8);
}

export function normalizeAvailableServers(detail: Pick<MovieDetail, "episodes"> | null | undefined): PlayerServer[] {
  if (!detail) return [];

  return detail.episodes
    .map((server, index) => {
      const items = Array.isArray(server.items)
        ? server.items
        : Array.isArray(server.server_data)
          ? server.server_data
          : [];

      return {
        name: decodeUnicode(server.server_name || `Server ${index + 1}`),
        items,
      };
    })
    .filter((server) => server.items.length > 0);
}

export function findEpisodeInServer(
  server: PlayerServer,
  episodeName: string,
  episodeSlug?: string,
  options?: { requirePlayable?: boolean }
): EpisodeItem | undefined {
  const requirePlayable = options?.requirePlayable ?? false;
  const matchesEpisode = (episode: EpisodeItem) => {
    if (requirePlayable && !isPlayableEpisode(episode)) return false;
    if (episodeSlug && episode.slug) return episode.slug === episodeSlug;
    return episode.name === episodeName;
  };

  return server.items.find(matchesEpisode);
}

export function pickEpisodeForServer(
  server: PlayerServer,
  episodeName: string,
  episodeSlug?: string
): EpisodeItem | undefined {
  return (
    findEpisodeInServer(server, episodeName, episodeSlug, { requirePlayable: true }) ||
    server.items.find((episode) => isPlayableEpisode(episode))
  );
}

export function resolveServerSelection(
  servers: PlayerServer[],
  options: ResolveServerSelectionOptions
): { selectedServer: PlayerServer | null; selectedEpisode: EpisodeItem | null } {
  if (!servers.length) {
    return { selectedServer: null, selectedEpisode: null };
  }

  const preferredServer = servers.find((server) => server.name === decodeUnicode(options.preferredServerName || ""));
  const searchOrder = preferredServer
    ? [preferredServer, ...servers.filter((server) => server !== preferredServer)]
    : servers;

  for (const server of searchOrder) {
    const matchedEpisode = findEpisodeInServer(server, options.episodeName, options.episodeSlug, {
      requirePlayable: options.requirePlayable,
    });
    if (matchedEpisode) {
      return { selectedServer: server, selectedEpisode: matchedEpisode };
    }
  }

  if (!options.fallbackToFirstPlayable) {
    return { selectedServer: preferredServer || null, selectedEpisode: null };
  }

  for (const server of searchOrder) {
    const firstPlayable = server.items.find((episode) => isPlayableEpisode(episode));
    if (firstPlayable) {
      return { selectedServer: server, selectedEpisode: firstPlayable };
    }
  }

  return { selectedServer: preferredServer || null, selectedEpisode: null };
}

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
