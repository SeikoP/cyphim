// Chỉ cho phép http(s) vào iframe: chặn javascript:/data: từ nguồn phát hoặc tham số route.
export function toSafeEmbedUrl(value: string | undefined | null): string {
  const text = String(value || "").trim();
  return /^https?:\/\//i.test(text) ? text : "";
}
