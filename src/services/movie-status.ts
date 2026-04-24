import { decodeUnicode } from "./api";

export interface MovieStatusMeta {
  statusLabel: string;
  totalEpisodesLabel: string | null;
  isCompleted: boolean;
}

export function getMovieStatusMeta(currentEpisode?: string, totalEpisodes?: number): MovieStatusMeta {
  const normalized = decodeUnicode(currentEpisode || "").trim();
  const lower = normalized.toLocaleLowerCase("vi");

  const isCompleted = lower.includes("hoàn tất") || lower.includes("full");
  const statusLabel = isCompleted ? "Hoàn tất" : normalized ? "Đang cập nhật" : "Chưa rõ";

  let totalEpisodesLabel: string | null = null;
  const episodeMatch = normalized.match(/\((\d+)\s*\/\s*(\d+)\)/);
  if (episodeMatch) {
    totalEpisodesLabel = `${episodeMatch[1]}/${episodeMatch[2]} tập`;
  } else if (typeof totalEpisodes === "number" && totalEpisodes > 0) {
    totalEpisodesLabel = `${totalEpisodes} tập`;
  }

  return {
    statusLabel,
    totalEpisodesLabel,
    isCompleted,
  };
}
