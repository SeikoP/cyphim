export function formatAirDate(airDate: string): string {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  if (airDate === today) return "Hôm nay";
  if (airDate === tomorrow) return "Ngày mai";
  return new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short" }).format(new Date(`${airDate}T00:00:00`));
}
