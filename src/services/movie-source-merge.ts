import type { EpisodeItem, MovieDetail, MovieSourceId } from "../types/movie";
import { normalizeEpisodeKey } from "../lib/episode-identity";

const SOURCE_PRIORITY: Record<MovieSourceId, number> = {
  phimapi: 0,
  ophim: 1,
};

export { normalizeEpisodeKey };

function episodeSortValue(episode: EpisodeItem): number {
  const key = episode.episodeKey || normalizeEpisodeKey(episode.name, episode.slug);
  const episodeNumber = key.match(/\d+/)?.[0];
  return episodeNumber ? Number(episodeNumber) : Number.MAX_SAFE_INTEGER;
}

function getEpisodeSourcePriority(episode: EpisodeItem): number {
  return episode.source ? SOURCE_PRIORITY[episode.source] : 99;
}

function isBetterEpisodeSource(candidate: EpisodeItem, current: EpisodeItem): boolean {
  const candidateDirect = Boolean(candidate.link_m3u8 || candidate.m3u8);
  const currentDirect = Boolean(current.link_m3u8 || current.m3u8);
  if (candidateDirect !== currentDirect) return candidateDirect;
  return getEpisodeSourcePriority(candidate) < getEpisodeSourcePriority(current);
}

function normalizeEpisodeItem(episode: EpisodeItem): EpisodeItem {
  return {
    ...episode,
    episodeKey: episode.episodeKey || normalizeEpisodeKey(episode.name, episode.slug),
  };
}

function normalizeEpisodeServer(server: MovieDetail["episodes"][number]): MovieDetail["episodes"][number] {
  if (Array.isArray(server.items)) {
    return { ...server, items: server.items.map(normalizeEpisodeItem) };
  }
  if (Array.isArray(server.server_data)) {
    return { ...server, server_data: server.server_data.map(normalizeEpisodeItem) };
  }
  return server;
}

export function mergeMovieSourceDetails(details: MovieDetail[]): MovieDetail {
  const validDetails = details.filter((detail) => detail.movie.slug);
  const [primary] = validDetails;
  if (!primary) {
    return { movie: { slug: "", name: "" }, episodes: [] };
  }

  const sourceRefs = { ...(primary.movie.sourceRefs ?? {}) };
  const canonicalMovieKey = validDetails.find((detail) => detail.movie.canonicalMovieKey)?.movie.canonicalMovieKey;
  for (const detail of validDetails) {
    if (detail.movie.source) {
      sourceRefs[detail.movie.source] = { slug: detail.movie.slug };
    }
    for (const [source, ref] of Object.entries(detail.movie.sourceRefs ?? {}) as Array<[MovieSourceId, { slug: string }]>) {
      sourceRefs[source] = ref;
    }
  }

  if (validDetails.length === 1) {
    return {
      ...primary,
      movie: {
        ...primary.movie,
        canonicalMovieKey: primary.movie.canonicalMovieKey || canonicalMovieKey,
        sourceRefs,
      },
      episodes: primary.episodes.map(normalizeEpisodeServer),
    };
  }

  const autoEpisodes = new Map<string, EpisodeItem>();
  const sourceServers = validDetails
    .flatMap((detail) => detail.episodes)
    .sort((left, right) => {
      const leftPriority = left.source ? SOURCE_PRIORITY[left.source] : 99;
      const rightPriority = right.source ? SOURCE_PRIORITY[right.source] : 99;
      if (leftPriority !== rightPriority) return leftPriority - rightPriority;
      return (left.server_name || "").localeCompare(right.server_name || "", "vi");
    });

  for (const server of sourceServers) {
    const items = Array.isArray(server.items)
      ? server.items
      : Array.isArray(server.server_data)
        ? server.server_data
        : [];

    for (const episode of items) {
      const episodeKey = episode.episodeKey || normalizeEpisodeKey(episode.name, episode.slug);
      if (!episodeKey) continue;

      const normalizedEpisode = { ...episode, episodeKey };
      const current = autoEpisodes.get(episodeKey);
      if (!current || isBetterEpisodeSource(normalizedEpisode, current)) {
        autoEpisodes.set(episodeKey, normalizedEpisode);
      }
    }
  }

  const autoServer = {
    server_name: "Tự động · Ưu tiên nguồn tốt nhất",
    items: Array.from(autoEpisodes.values()).sort((left, right) => {
      const leftValue = episodeSortValue(left);
      const rightValue = episodeSortValue(right);
      if (leftValue !== rightValue) return leftValue - rightValue;
      return (left.episodeKey || left.name).localeCompare(right.episodeKey || right.name, "vi");
    }),
    isAutoMerged: true,
  };

  return {
    movie: {
      ...primary.movie,
      canonicalMovieKey: primary.movie.canonicalMovieKey || canonicalMovieKey,
      sourceRefs,
    },
    episodes: [
      autoServer,
      ...sourceServers,
    ],
  };
}
