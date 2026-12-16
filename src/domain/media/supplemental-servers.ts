import { normalizeEpisodeKey } from "../../lib/episode-identity";
import type { EpisodeItem } from "../../types/movie";
import type { PlayerServer } from "./playback-sources";

// Đưa server của nguồn phụ về cùng danh tính tập với PhimAPI (movieSlug + episodeKey giữ nguyên),
// để lịch sử xem, chuyển tập và resume không phân biệt tập đang phát từ nguồn nào.
export function alignSupplementalServers(
  primaryServers: PlayerServer[],
  supplementalServers: PlayerServer[],
  label: string,
): PlayerServer[] {
  const primaryByKey = new Map<string, EpisodeItem>();
  for (const server of primaryServers) {
    for (const episode of server.items) {
      const key = episode.episodeKey || normalizeEpisodeKey(episode.name, episode.slug);
      if (key && !primaryByKey.has(key)) primaryByKey.set(key, episode);
    }
  }

  return supplementalServers
    .map((server) => ({
      name: `${server.name} · ${label}`,
      items: server.items
        .filter((episode) => Boolean(episode.link_m3u8 || episode.link_embed))
        .map((episode) => {
          const episodeKey = normalizeEpisodeKey(episode.name, episode.slug);
          const primary = episodeKey ? primaryByKey.get(episodeKey) : undefined;
          return {
            ...episode,
            name: primary?.name || episode.name,
            slug: primary?.slug || episode.slug,
            episodeKey: episodeKey || undefined,
          };
        }),
    }))
    .filter((server) => server.items.length > 0);
}

// Gộp server phụ vào sau server PhimAPI, bỏ trùng tên khi tải lại.
export function mergeSupplementalServers(primaryServers: PlayerServer[], supplemental: PlayerServer[]): PlayerServer[] {
  const names = new Set(primaryServers.map((server) => server.name));
  return [...primaryServers, ...supplemental.filter((server) => !names.has(server.name))];
}

// Server đến từ nguồn phụ (không phải PhimAPI), dùng để giữ lại khi chuyển tập trong cùng phim.
export function isSupplementalServer(server: PlayerServer): boolean {
  return server.items.some((episode) => Boolean(episode.source && episode.source !== "phimapi"));
}
