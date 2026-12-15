import { decodeUnicode } from "../../services/text";
import { normalizeEpisodeKey } from "../../lib/episode-identity";
import type { EpisodeItem, MovieDetail } from "../../types/movie";
import { findServerByName, isAudioCompatible } from "./server-audio";

export interface PlayerServer {
  name: string;
  items: EpisodeItem[];
}

export type PlaybackSourcePreference = "direct" | "embed";

export interface ResolveServerSelectionOptions {
  preferredServerName?: string;
  episodeName: string;
  episodeSlug?: string;
  requirePlayable?: boolean;
  fallbackToFirstPlayable?: boolean;
}

export function isPlayableEpisode(episode: EpisodeItem): boolean {
  return Boolean(episode.link_embed || episode.link_m3u8);
}

export function hasDirectPlaybackSource(episode: EpisodeItem): boolean {
  return Boolean(episode.link_m3u8 || episode.m3u8);
}

export function hasEmbedPlaybackSource(episode: EpisodeItem): boolean {
  return Boolean(episode.link_embed || episode.embed);
}

export function resolveEpisodeSourcePreference(
  episode: EpisodeItem,
  preferredSource?: PlaybackSourcePreference | ""
): PlaybackSourcePreference | null {
  if (preferredSource === "embed" && hasEmbedPlaybackSource(episode)) {
    return "embed";
  }

  if (hasDirectPlaybackSource(episode)) {
    return "direct";
  }

  if (hasEmbedPlaybackSource(episode)) {
    return "embed";
  }

  return null;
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
  const requestedEpisodeKey = normalizeEpisodeKey(episodeName, episodeSlug);
  const matchesEpisode = (episode: EpisodeItem) => {
    if (requirePlayable && !isPlayableEpisode(episode)) return false;
    const currentEpisodeKey = episode.episodeKey || normalizeEpisodeKey(episode.name, episode.slug);
    if (episodeSlug && episode.slug === episodeSlug) return true;
    if (requestedEpisodeKey && currentEpisodeKey === requestedEpisodeKey) return true;
    return episode.name === episodeName;
  };

  return server.items.find(matchesEpisode);
}

// Tập kế tiếp có nguồn phát được, bỏ qua tập trống link. Không tìm thấy tập hiện tại → null.
export function findNextPlayableEpisode(
  server: PlayerServer,
  episodeName: string,
  episodeSlug?: string
): EpisodeItem | null {
  const current = findEpisodeInServer(server, episodeName, episodeSlug);
  if (!current) return null;
  const currentIndex = server.items.indexOf(current);
  return server.items.slice(currentIndex + 1).find((episode) => isPlayableEpisode(episode)) ?? null;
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

  const preferredName = decodeUnicode(options.preferredServerName || "");
  const preferredServer = findServerByName(servers, preferredName);
  // Khi server ưu tiên không còn, thử các server cùng loại tiếng (lồng tiếng/Vietsub) trước.
  const others = servers.filter((server) => server !== preferredServer);
  const sameAudio = preferredName ? others.filter((server) => isAudioCompatible(preferredName, server.name)) : others;
  const otherAudio = preferredName ? others.filter((server) => !isAudioCompatible(preferredName, server.name)) : [];
  const searchOrder = preferredServer
    ? [preferredServer, ...sameAudio, ...otherAudio]
    : [...sameAudio, ...otherAudio];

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
