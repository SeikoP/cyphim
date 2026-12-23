import type { AppTone, VideoQuality } from "../types/movie";

export const QUALITY_OPTIONS: VideoQuality[] = [
  "auto",
  "360p",
  "480p",
  "720p",
  "1080p",
  "2160p",
];

export const APP_TONE_OPTIONS: Array<{ value: AppTone; label: string; description: string }> = [
  { value: "ember", label: "Lục bảo điện ảnh", description: "Tông mặc định OLED với điểm nhấn xanh lục bảo." },
  { value: "gold", label: "Hổ phách", description: "Sang hơn, dịu hơn, hợp kiểu thư viện phim cổ điển." },
  { value: "ocean", label: "Xanh lam", description: "Mát hơn, sáng rõ hơn ở các điểm nhấn và nút chính." },
  { value: "jade", label: "Ngọc lục", description: "Êm hơn, hiện đại hơn, giảm cảm giác đỏ gắt toàn trang." },
  { value: "violet", label: "Tím điện ảnh", description: "Tím sâu với điểm sáng dịu cho cảm giác màn ảnh đêm." },
  { value: "wine", label: "Đỏ rượu vang", description: "Đỏ trầm, ấm và đậm chất phòng chiếu cổ điển." },
  { value: "mono", label: "Trắng đen OLED", description: "Tối giản đơn sắc, tương phản rõ trên màn hình OLED." },
];
