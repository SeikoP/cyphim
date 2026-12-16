// Quyết định cách xử lý lỗi hls.js: ưu tiên tự hồi phục trên cùng nguồn,
// chỉ đổi server/nguồn khi nguồn hiện tại thật sự hỏng (tránh nhảy nguồn liên tục).

export type HlsErrorAction = "ignore" | "retry-load" | "recover-media" | "fallback";

export const HLS_MAX_NETWORK_RETRIES = 3;
export const HLS_MAX_MEDIA_RECOVERIES = 2;

export interface HlsErrorPolicyInput {
  details: string;
  fatal: boolean;
  isNetworkError: boolean;
  isMediaError: boolean;
  // Đã phát được (canplay) ít nhất một lần trên nguồn này.
  hasStarted: boolean;
  networkRetries: number;
  mediaRecoveries: number;
}

export function decideHlsErrorAction(input: HlsErrorPolicyInput): HlsErrorAction {
  if (!input.fatal) {
    // Nguồn không tương thích khi khởi động thì đổi ngay; giữa chừng hls.js tự bỏ qua đoạn lỗi
    // (thường là đoạn quảng cáo chèn vào playlist), không cần đổi nguồn.
    if (input.details === "fragParsingError" && !input.hasStarted) return "fallback";
    return "ignore";
  }

  if (input.isNetworkError) {
    // Không tải được playlist chính: nguồn chết, thử lại không giúp gì.
    if (input.details.startsWith("manifest")) return "fallback";
    return input.networkRetries < HLS_MAX_NETWORK_RETRIES ? "retry-load" : "fallback";
  }

  if (input.isMediaError) {
    return input.mediaRecoveries < HLS_MAX_MEDIA_RECOVERIES ? "recover-media" : "fallback";
  }

  return "fallback";
}
