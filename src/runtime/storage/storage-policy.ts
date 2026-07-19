export type StorageScope = "local-only" | "local-first-cloud-sync" | "cache-with-ttl";

export interface StoragePolicyEntry {
  key: string;
  scope: StorageScope;
  description: string;
  ttlMs?: number;
}

export const STORAGE_POLICY: StoragePolicyEntry[] = [
  {
    key: "cyphim_favorites_v1",
    scope: "local-first-cloud-sync",
    description: "Danh sách yêu thích cục bộ, đồng bộ về cloud khi có tài khoản.",
  },
  {
    key: "cyphim_continue_v1",
    scope: "local-first-cloud-sync",
    description: "Lịch sử xem và tiến trình xem tiếp, lưu cục bộ để resume tức thì.",
  },
  {
    key: "cyphim_user_settings_v1",
    scope: "local-first-cloud-sync",
    description: "Thiết lập người dùng local-first, đồng bộ cloud khi khả dụng.",
  },
  {
    key: "cyphim_offline_downloads_v1",
    scope: "local-only",
    description: "Metadata các bản tải offline trên thiết bị hiện tại.",
  },
  {
    key: "cyphim_watchlists_v1",
    scope: "local-first-cloud-sync",
    description: "Danh sách watchlist local-first, ưu tiên cloud khi đăng nhập.",
  },
  {
    key: "cyphim_watchlist_items_v1",
    scope: "local-first-cloud-sync",
    description: "Các item trong watchlist, lưu local để UX không block.",
  },
  {
    key: "cyphim_view_events_v2",
    scope: "local-only",
    description: "Sự kiện xem dùng cho trending/ranking local.",
  },
  {
    key: "cyphim_episode_tracker_v1",
    scope: "local-first-cloud-sync",
    description: "Theo dõi tập đã thấy và tập mới để hiển thị badge nhất quán trong app.",
  },
  {
    key: "home_trending_v1_",
    scope: "cache-with-ttl",
    description: "Cache trending preview trên trang chủ.",
    ttlMs: 30 * 60 * 1000,
  },
  {
    key: "tmdb_trending_section_v3_",
    scope: "cache-with-ttl",
    description: "Cache section trending TMDB.",
    ttlMs: 30 * 60 * 1000,
  },
  {
    key: "tmdb_trending_section_v2_",
    scope: "cache-with-ttl",
    description: "Cache section trending TMDB theo phiên bản cũ.",
    ttlMs: 30 * 60 * 1000,
  },
  {
    key: "tmdb_trending_v1",
    scope: "cache-with-ttl",
    description: "Cache danh sách trending TMDB tổng hợp.",
    ttlMs: 30 * 60 * 1000,
  },
  {
    key: "tmdb_ranking_v1_",
    scope: "cache-with-ttl",
    description: "Cache bảng xếp hạng TMDB phiên bản cũ.",
    ttlMs: 30 * 60 * 1000,
  },
  {
    key: "tmdb_ranking_v2_",
    scope: "cache-with-ttl",
    description: "Cache bảng xếp hạng TMDB.",
    ttlMs: 30 * 60 * 1000,
  },
  {
    key: "tmdb_image_gallery_v1_",
    scope: "cache-with-ttl",
    description: "Cache gallery ảnh backdrop/poster TMDB cho trang chi tiết phim.",
    ttlMs: 24 * 60 * 60 * 1000,
  },
  {
    key: "tmdb_personal_schedule_v1_",
    scope: "cache-with-ttl",
    description: "Cache lịch tập sắp phát của thư viện cá nhân từ TMDB.",
    ttlMs: 6 * 60 * 60 * 1000,
  },
  {
    key: "taxonomy_options_v2",
    scope: "cache-with-ttl",
    description: "Cache taxonomy OPhim để giảm gọi API filter.",
    ttlMs: 60 * 60 * 1000,
  },
  {
    key: "ophim_home_section_v1_",
    scope: "cache-with-ttl",
    description: "Cache các rail nội dung OPhim trên trang chủ.",
    ttlMs: 20 * 60 * 1000,
  },
  {
    key: "ophim_browse_v1_",
    scope: "cache-with-ttl",
    description: "Cache danh sách duyệt kho phim OPhim theo bộ lọc.",
    ttlMs: 20 * 60 * 1000,
  },
  {
    key: "translate_basic_v1_",
    scope: "cache-with-ttl",
    description: "Cache bản dịch mô tả tự động để tránh gọi lại translate API.",
    ttlMs: 7 * 24 * 60 * 60 * 1000,
  },
];

export function findStoragePolicyByKey(key: string): StoragePolicyEntry | undefined {
  return STORAGE_POLICY.find((entry) => key === entry.key || key.startsWith(entry.key));
}
