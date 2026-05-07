import type { ContinueWatchingItem } from "../../services/library";

export function formatHistoryTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatHistoryDate(timestamp: number): string {
  if (!timestamp) return "Vừa xong";
  return new Date(timestamp).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatHistoryProgressSource(source?: ContinueWatchingItem["progressSource"]): string {
  switch (source) {
    case "native":
      return "Android native";
    case "offline":
      return "Offline";
    case "hls":
      return "HLS";
    case "mpegts":
      return "MPEG-TS";
    case "embed":
      return "Embed";
    case "media":
      return "Media";
    case "estimated":
      return "Ước lượng";
    case "direct":
      return "Trực tiếp";
    default:
      return "";
  }
}
