// Lỗi toàn cục vô hại: chỉ ghi log, không được thay thế màn hình hiện tại bằng panel lỗi.
const BENIGN_MESSAGE_PATTERNS: RegExp[] = [
  /ResizeObserver loop/i,
  /^script error\.?$/i,
  /the play\(\) request was interrupted/i,
  /the operation was aborted/i,
  /aborterror/i,
  /failed to fetch/i,
  /load failed/i,
  /networkerror/i,
  /network request failed/i,
];

function readMessage(value: unknown): string {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "message" in value) {
    return String((value as { message?: unknown }).message ?? "");
  }
  return "";
}

export function isBenignRuntimeError(value: unknown, fallbackMessage = ""): boolean {
  const message = readMessage(value) || fallbackMessage;
  if (!message) return false;
  return BENIGN_MESSAGE_PATTERNS.some((pattern) => pattern.test(message));
}
