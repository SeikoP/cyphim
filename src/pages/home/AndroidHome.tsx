import { useState } from "react";
import { AndroidPosterTile, AndroidRail } from "../../components/AndroidRail";
import { formatAirDate } from "../../lib/air-date";
import { getContinueProgressPercent, getContinueRemainingLabel } from "../../services/continue-progress";
import type { ContinueWatchingItem } from "../../services/library";
import type { PersonalScheduleEntry } from "../../services/personal-schedule";
import { getPosterUrl } from "../../services/poster";
import { decodeUnicode, formatEpisodeLabel } from "../../services/text";
import { getTmdbTitle, type TmdbMovie } from "../../services/tmdb-ranking";
import { AndroidHomeHero, AndroidHomeWelcome } from "./AndroidHomeHero";
import { useHomeLatestMovies } from "./useHomeLatestMovies";

const LATEST_LIMIT = 12;
const TRENDING_TYPES = [
  { value: "tv", label: "Phim bộ" },
  { value: "movie", label: "Phim lẻ" },
] as const;

type TrendingType = (typeof TRENDING_TYPES)[number]["value"];

interface AndroidTrendingRailProps {
  movies: TmdbMovie[];
  type: TrendingType;
  loading: boolean;
  error: string;
  getImageUrl: (movie: TmdbMovie) => string;
  onTypeChange: (type: TrendingType) => void;
  onOpen: (movie: TmdbMovie) => Promise<unknown>;
}

interface AndroidHomeProps {
  continueItems: ContinueWatchingItem[];
  getContinuePoster: (item: ContinueWatchingItem) => string;
  getPlayHref: (item: ContinueWatchingItem) => string;
  browseHref: string;
  schedule: { entries: PersonalScheduleEntry[]; loading: boolean; error: string };
  trending: AndroidTrendingRailProps;
}

function AndroidTrendingRail({ movies, type, loading, error, getImageUrl, onTypeChange, onOpen }: AndroidTrendingRailProps) {
  const [openingId, setOpeningId] = useState<number | null>(null);
  const open = (movie: TmdbMovie) => {
    // Phải tra phim tương ứng trên PhimAPI trước, nên báo bận ngay tại poster.
    setOpeningId(movie.id);
    onOpen(movie).catch(() => undefined).finally(() => setOpeningId(null));
  };
  return (
    <AndroidRail
      title="Xu hướng tuần này"
      linkTo="/xep-hang"
      loading={loading && movies.length === 0}
      message={movies.length === 0 ? error || "Chưa có dữ liệu xu hướng." : undefined}
      controls={(
        <div className="cp-android-screen-ranges" role="group" aria-label="Loại phim xu hướng">
          {TRENDING_TYPES.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={type === option.value}
              onClick={() => onTypeChange(option.value)}
              className="cp-android-screen-range"
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
    >
      {movies.map((movie) => (
        <AndroidPosterTile
          key={`${movie.media_type}-${movie.id}`}
          title={getTmdbTitle(movie)}
          imageUrl={getImageUrl(movie)}
          meta={(movie.release_date || movie.first_air_date || "").slice(0, 4)}
          busy={openingId === movie.id}
          onSelect={() => open(movie)}
        />
      ))}
    </AndroidRail>
  );
}

function AndroidLatestRail() {
  const { movies, loading, error } = useHomeLatestMovies(LATEST_LIMIT);
  return (
    <AndroidRail
      title="Phim mới cập nhật"
      linkTo="/danh-sach/phim-moi-cap-nhat"
      loading={loading}
      message={error ? "Không thể tải phim mới cập nhật." : movies.length === 0 ? "Chưa có phim mới cập nhật." : undefined}
    >
      {movies.map((movie) => (
        <AndroidPosterTile
          key={movie.slug}
          to={`/phim/${encodeURIComponent(movie.slug)}`}
          title={decodeUnicode(movie.name || movie.origin_name || movie.slug)}
          imageUrl={getPosterUrl(movie)}
          meta={formatEpisodeLabel(movie.current_episode || movie.episode_current || "") || String(movie.year || "")}
        />
      ))}
    </AndroidRail>
  );
}

export function AndroidHome({ continueItems, getContinuePoster, getPlayHref, browseHref, schedule, trending }: AndroidHomeProps) {
  const [current, ...others] = continueItems;
  const showSchedule = schedule.loading || Boolean(schedule.error) || schedule.entries.length > 0;
  return (
    <div className="cp-android-screen cp-reveal">
      <h1 className="sr-only">Trang chủ</h1>
      {current ? (
        <AndroidHomeHero item={current} posterUrl={getContinuePoster(current)} playHref={getPlayHref(current)} />
      ) : (
        <AndroidHomeWelcome browseHref={browseHref} />
      )}
      {others.length > 0 && (
        <AndroidRail title="Đang xem dở" linkTo="/lich-su" linkLabel="Lịch sử">
          {others.map((item) => (
            <AndroidPosterTile
              key={item.movieSlug}
              to={getPlayHref(item)}
              title={item.movieName}
              imageUrl={getContinuePoster(item)}
              meta={[formatEpisodeLabel(item.episodeName), getContinueRemainingLabel(item)].filter(Boolean).join(" · ")}
              progress={getContinueProgressPercent(item)}
            />
          ))}
        </AndroidRail>
      )}
      {showSchedule && (
        <AndroidRail
          title="Sắp có tập mới"
          loading={schedule.loading && schedule.entries.length === 0}
          message={schedule.entries.length === 0 ? schedule.error : undefined}
        >
          {schedule.entries.map((entry) => (
            <AndroidPosterTile
              key={entry.id}
              to={`/phim/${encodeURIComponent(entry.movieSlug)}`}
              title={entry.title}
              imageUrl={entry.posterUrl}
              meta={`Tập ${entry.nextEpisode.episodeNumber} · ${formatAirDate(entry.nextEpisode.airDate)}`}
            />
          ))}
        </AndroidRail>
      )}
      <AndroidTrendingRail {...trending} />
      <AndroidLatestRail />
    </div>
  );
}
