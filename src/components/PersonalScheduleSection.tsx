import { Link } from "react-router-dom";
import type { PersonalScheduleEntry } from "../services/personal-schedule";

interface PersonalScheduleSectionProps {
  entries: PersonalScheduleEntry[];
  loading: boolean;
  error: string;
}

function formatAirDate(airDate: string): string {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  if (airDate === today) return "Hôm nay";
  if (airDate === tomorrow) return "Ngày mai";
  return new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short" }).format(new Date(`${airDate}T00:00:00`));
}

export function PersonalScheduleSection({ entries, loading, error }: PersonalScheduleSectionProps) {
  return (
    <section id="lich-chieu-ca-nhan" className="cp-reveal" style={{ animationDelay: "100ms" }}>
      <div className="cp-section-header">
        <div>
          <p className="cp-eyebrow">Theo dõi cá nhân</p>
          <h2 className="cp-title-section mt-1">Lịch chiếu của bạn</h2>
          <p className="mt-1 text-xs text-slate-500">Ngày phát sóng dự kiến từ TMDB cho phim trong lịch sử xem và yêu thích.</p>
        </div>
        {entries.length > 0 && <span className="cp-chip">{entries.length} tập sắp tới</span>}
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-24 animate-pulse rounded-lg bg-white/[0.04]" />)}
        </div>
      ) : error ? (
        <div className="cp-detail-section p-4 text-sm text-slate-400">{error}</div>
      ) : entries.length === 0 ? (
        <div className="cp-detail-section p-4 text-sm text-slate-400">
          Chưa có tập sắp phát trong phim bạn đang theo dõi.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {entries.slice(0, 8).map((entry) => (
            <Link
              key={entry.id}
              to={`/phim/${encodeURIComponent(entry.movieSlug)}`}
              className="cp-home-list-row group flex gap-3 p-3 transition-colors hover:bg-white/[0.04]"
            >
              <div className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[#1b2130]">
                {entry.posterUrl ? <img src={entry.posterUrl} alt={entry.title} loading="lazy" className="h-full w-full object-cover" /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm font-semibold text-slate-100 group-hover:text-white">{entry.title}</p>
                <p className="mt-2 text-xs text-cinema-accent">Tập {entry.nextEpisode.episodeNumber} · {formatAirDate(entry.nextEpisode.airDate)}</p>
                <p className="mt-1 text-[11px] text-slate-500">Mùa {entry.nextEpisode.seasonNumber} · Dự kiến phát</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
