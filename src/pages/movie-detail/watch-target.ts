import { isPlayableEpisode, type PlayerServer } from "../../domain/media/playback-sources";
import { findCurrentEpisodeIndex } from "../../features/player/components/episode-window";
import { getContinueResumeTime, isContinueCompleted } from "../../services/continue-progress";
import type { ContinueWatchingItem } from "../../services/library";
import { formatEpisodeLabel } from "../../services/text";
import type { EpisodeItem } from "../../types/movie";

export interface WatchTarget {
  serverName: string;
  episode: EpisodeItem;
  label: string;
  resumeAt: number;
  /** Mốc xem của chính tập sẽ phát, khi đang xem dở. */
  progressItem?: ContinueWatchingItem;
}

export function getMovieHistory(items: ContinueWatchingItem[], movieSlug: string): ContinueWatchingItem[] {
  return items
    .filter((item) => item.movieSlug === movieSlug)
    .sort((left, right) => right.updatedAt - left.updatedAt);
}

function findNextPlayable(episodes: EpisodeItem[], currentIndex: number): EpisodeItem | undefined {
  return episodes.slice(currentIndex + 1).find(isPlayableEpisode);
}

/** Chọn tập cho nút xem chính: tập đang dở, tập kế tiếp nếu đã xem xong, hoặc tập đầu. */
export function resolveWatchTarget(servers: PlayerServer[], history: ContinueWatchingItem[]): WatchTarget | null {
  const latest = history[0];
  for (const server of latest ? servers : []) {
    const index = findCurrentEpisodeIndex(server.items, latest.episodeName, latest.episodeSlug || "");
    const episode = server.items[index];
    if (!episode || !isPlayableEpisode(episode)) continue;

    const single = server.items.length === 1;
    const name = formatEpisodeLabel(episode.name);
    if (!isContinueCompleted(latest)) {
      return {
        serverName: server.name,
        episode,
        label: single ? "Xem tiếp" : `Xem tiếp ${name}`,
        resumeAt: getContinueResumeTime(latest),
        progressItem: latest,
      };
    }
    const next = findNextPlayable(server.items, index);
    if (next) return { serverName: server.name, episode: next, label: `Xem ${formatEpisodeLabel(next.name)}`, resumeAt: 0 };
    return { serverName: server.name, episode, label: single ? "Xem lại" : `Xem lại ${name}`, resumeAt: 0 };
  }

  for (const server of servers) {
    const episode = server.items.find(isPlayableEpisode);
    if (!episode) continue;
    const label = server.items.length === 1 ? "Xem phim" : `Xem ${formatEpisodeLabel(episode.name)}`;
    return { serverName: server.name, episode, label, resumeAt: 0 };
  }
  return null;
}
