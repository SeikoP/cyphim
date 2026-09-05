import { decodeUnicode } from "./text";

export interface MovieStatusMeta {
  statusLabel: string;
  totalEpisodesLabel: string | null;
  isCompleted: boolean;
}

const COMPLETED_STATUS_PATTERNS = [
  /\bhoan\s*tat\b/i,
  /\bhoan\s*thanh\b/i,
  /\bfull\b/i,
  /\bend(?:ed)?\b/i,
  /\btron\s*bo\b/i,
];

export function isCompletedEpisodeStatus(currentEpisode?: string): boolean {
  const normalized = decodeUnicode(currentEpisode || "").trim();
  if (!normalized) return false;

  const asciiNormalized = normalized
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");

  return COMPLETED_STATUS_PATTERNS.some((pattern) => pattern.test(asciiNormalized));
}

export function getMovieStatusMeta(currentEpisode?: string, totalEpisodes?: number): MovieStatusMeta {
  const normalized = decodeUnicode(currentEpisode || "").trim();
  const isCompleted = isCompletedEpisodeStatus(normalized);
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
