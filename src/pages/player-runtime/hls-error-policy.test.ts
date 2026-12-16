import { describe, expect, it } from "vitest";
import { decideHlsErrorAction, HLS_MAX_MEDIA_RECOVERIES, HLS_MAX_NETWORK_RETRIES, type HlsErrorPolicyInput } from "./hls-error-policy";

const input = (patch: Partial<HlsErrorPolicyInput>): HlsErrorPolicyInput => ({
  details: "fragLoadError",
  fatal: true,
  isNetworkError: false,
  isMediaError: false,
  hasStarted: true,
  networkRetries: 0,
  mediaRecoveries: 0,
  ...patch,
});

describe("chính sách lỗi HLS (không nhảy nguồn khi đang xem)", () => {
  it("bỏ qua đoạn lỗi giữa chừng (vd đoạn quảng cáo) thay vì đổi server", () => {
    expect(decideHlsErrorAction(input({ details: "fragParsingError", fatal: false, hasStarted: true }))).toBe("ignore");
  });

  it("đổi nguồn khi nguồn không tương thích ngay từ lúc khởi động", () => {
    expect(decideHlsErrorAction(input({ details: "fragParsingError", fatal: false, hasStarted: false }))).toBe("fallback");
  });

  it("bỏ qua các lỗi không nghiêm trọng khác", () => {
    expect(decideHlsErrorAction(input({ details: "bufferStalledError", fatal: false }))).toBe("ignore");
  });

  it("lỗi mạng khi tải đoạn: thử lại trên cùng nguồn trước, hết lượt mới đổi nguồn", () => {
    const network = { isNetworkError: true, details: "fragLoadError" };
    expect(decideHlsErrorAction(input({ ...network, networkRetries: 0 }))).toBe("retry-load");
    expect(decideHlsErrorAction(input({ ...network, networkRetries: HLS_MAX_NETWORK_RETRIES - 1 }))).toBe("retry-load");
    expect(decideHlsErrorAction(input({ ...network, networkRetries: HLS_MAX_NETWORK_RETRIES }))).toBe("fallback");
  });

  it("không tải được playlist chính thì đổi nguồn ngay", () => {
    expect(decideHlsErrorAction(input({ isNetworkError: true, details: "manifestLoadError" }))).toBe("fallback");
  });

  it("lỗi giải mã: hồi phục trên cùng nguồn trước, lặp lại nhiều lần mới đổi nguồn", () => {
    expect(decideHlsErrorAction(input({ isMediaError: true, details: "bufferAppendError" }))).toBe("recover-media");
    expect(decideHlsErrorAction(input({ isMediaError: true, mediaRecoveries: HLS_MAX_MEDIA_RECOVERIES }))).toBe("fallback");
  });
});
