/**
 * Trending & Ranking Engine — hoàn toàn local, không cần server.
 *
 * Mỗi lần người dùng mở chi tiết phim, một ViewEvent được ghi vào localStorage.
 * Điểm trending = tổng các lượt xem với trọng số giảm dần theo thời gian
 * (công thức Hacker News style):
 *   score = Σ  1 / (age_hours + 2)^1.8
 *
 * Lịch sử bị cắt sau 30 ngày để không phình bộ nhớ.
 */

import { LIBRARY_UPDATED_EVENT } from "./library";

const VIEW_EVENTS_KEY = "cyphim_view_events_v2";
const MAX_EVENTS = 2000;
const RETENTION_DAYS = 30;
const TRENDING_WINDOW_DAYS = 7;

export interface ViewEvent {
  slug: string;
  name: string;
  posterUrl: string;
  year?: number;
  quality?: string;
  lang?: string;
  episode?: string;
  ts: number; // epoch ms
}

export interface TrendingMovie {
  slug: string;
  name: string;
  posterUrl: string;
  year?: number;
  quality?: string;
  lang?: string;
  episode?: string;
  score: number; // trending score (floating)
  viewCount: number; // số lần xem trong cửa sổ trending
  totalViews: number; // tổng lượt xem all-time
}

// ─── Đọc / ghi sự kiện ──────────────────────────────────────────────────────

function readEvents(): ViewEvent[] {
  try {
    const raw = localStorage.getItem(VIEW_EVENTS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as ViewEvent[];
  } catch {
    return [];
  }
}

function writeEvents(events: ViewEvent[]) {
  localStorage.setItem(VIEW_EVENTS_KEY, JSON.stringify(events));
  window.dispatchEvent(new CustomEvent(LIBRARY_UPDATED_EVENT));
}

/** Ghi nhận lượt xem phim. Gọi khi người dùng mở trang chi tiết hoặc bắt đầu xem. */
export function recordView(movie: {
  slug: string;
  name: string;
  posterUrl: string;
  year?: number;
  quality?: string;
  lang?: string;
  episode?: string;
}) {
  if (!movie.slug) return;

  const now = Date.now();
  const cutoff = now - RETENTION_DAYS * 24 * 3600 * 1000;

  const events = readEvents().filter((e) => e.ts >= cutoff);

  events.push({
    slug: movie.slug,
    name: movie.name || movie.slug,
    posterUrl: movie.posterUrl || "",
    year: movie.year,
    quality: movie.quality,
    lang: movie.lang,
    episode: movie.episode,
    ts: now
  });

  // Giữ MAX_EVENTS sự kiện gần nhất
  writeEvents(events.slice(-MAX_EVENTS));
}

// ─── Tính toán trending ──────────────────────────────────────────────────────

function trendingScore(ageMs: number): number {
  const ageHours = ageMs / 3_600_000;
  return 1 / Math.pow(ageHours + 2, 1.8);
}

/** Lấy danh sách phim trending (cửa sổ 7 ngày, nhiều nhất limit bộ phim). */
export function getTrendingMovies(limit = 10): TrendingMovie[] {
  const now = Date.now();
  const windowCutoff = now - TRENDING_WINDOW_DAYS * 24 * 3600 * 1000;
  const events = readEvents();

  // Nhóm theo slug
  const map = new Map<string, { meta: Omit<ViewEvent, "ts">; score: number; viewCount: number; totalViews: number }>();

  for (const event of events) {
    const existing = map.get(event.slug);
    const isInWindow = event.ts >= windowCutoff;
    const score = isInWindow ? trendingScore(now - event.ts) : 0;
    const viewCount = isInWindow ? 1 : 0;

    if (existing) {
      existing.score += score;
      existing.viewCount += viewCount;
      existing.totalViews += 1;
      // Cập nhật metadata theo event mới nhất
      if (event.ts > (events.find((e) => e.slug === event.slug && e !== event)?.ts ?? 0)) {
        existing.meta = { slug: event.slug, name: event.name, posterUrl: event.posterUrl, year: event.year, quality: event.quality, lang: event.lang, episode: event.episode };
      }
    } else {
      map.set(event.slug, {
        meta: { slug: event.slug, name: event.name, posterUrl: event.posterUrl, year: event.year, quality: event.quality, lang: event.lang, episode: event.episode },
        score,
        viewCount,
        totalViews: 1
      });
    }
  }

  return Array.from(map.values())
    .filter((item) => item.viewCount > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => ({ ...item.meta, score: item.score, viewCount: item.viewCount, totalViews: item.totalViews }));
}

/** Lấy danh sách phim xem nhiều nhất (all-time). */
export function getTopViewedMovies(limit = 20): TrendingMovie[] {
  const events = readEvents();

  const map = new Map<string, { meta: Omit<ViewEvent, "ts">; totalViews: number; latestTs: number }>();

  for (const event of events) {
    const existing = map.get(event.slug);
    if (existing) {
      existing.totalViews += 1;
      if (event.ts > existing.latestTs) {
        existing.latestTs = event.ts;
        existing.meta = { slug: event.slug, name: event.name, posterUrl: event.posterUrl, year: event.year, quality: event.quality, lang: event.lang, episode: event.episode };
      }
    } else {
      map.set(event.slug, {
        meta: { slug: event.slug, name: event.name, posterUrl: event.posterUrl, year: event.year, quality: event.quality, lang: event.lang, episode: event.episode },
        totalViews: 1,
        latestTs: event.ts
      });
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.totalViews - a.totalViews)
    .slice(0, limit)
    .map((item) => ({ ...item.meta, score: 0, viewCount: item.totalViews, totalViews: item.totalViews }));
}

/** Tổng số lượt xem all-time của một phim (dùng cho badge). */
export function getViewCount(slug: string): number {
  return readEvents().filter((e) => e.slug === slug).length;
}

/** Lắng nghe thay đổi dữ liệu trending (khi có lượt xem mới). */
export function onTrendingUpdated(cb: () => void): () => void {
  const handler = () => cb();
  window.addEventListener(LIBRARY_UPDATED_EVENT, handler);
  return () => window.removeEventListener(LIBRARY_UPDATED_EVENT, handler);
}
