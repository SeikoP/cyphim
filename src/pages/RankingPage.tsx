import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { getLocationHref, navigateBackWithFallback, useAndroidBackHandler } from "../lib/android-navigation";
import { useOverlayLayer } from "../contexts/use-overlay-layer";
import { useAndroidDiscoverySession } from "../lib/android-discovery-session";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import {
  getTmdbPosterUrl,
  getTmdbRanking,
  getTmdbTitle,
  TmdbPartialRankingError,
  TMDB_GENRES,
  TMDB_REGIONS,
  TMDB_YEARS,
  type TmdbMediaType,
  type TmdbMovie,
  type TmdbRankingSort,
  type TmdbRatingThreshold,
  type TmdbTimeWindow,
  type TmdbVoteCountThreshold,
} from "../services/tmdb-ranking";
import { normalizeDescription } from "../services/text";
import { resolveTmdbMovieHref } from "../services/playable-movie";
import { translateToVietnamese } from "../services/translation";
import { AndroidRankingList } from "./ranking/AndroidRankingList";

type Tab = { label: string; mediaType: TmdbMediaType };

const TABS: Tab[] = [
  { label: "Tất cả", mediaType: "all" },
  { label: "Phim lẻ", mediaType: "movie" },
  { label: "Series / TV", mediaType: "tv" },
];

const TIME_WINDOWS: Array<{ label: string; value: TmdbTimeWindow }> = [
  { label: "Tuần", value: "week" },
  { label: "Ngày", value: "day" },
];

const SORT_OPTIONS: Array<{ label: string; value: TmdbRankingSort }> = [
  { label: "Phổ biến", value: "popularity.desc" },
  { label: "Điểm cao", value: "vote_average.desc" },
  { label: "Mới phát hành", value: "release_date.desc" },
  { label: "Nhiều vote", value: "vote_count.desc" },
];

const RATING_OPTIONS: Array<{ label: string; value: TmdbRatingThreshold }> = [
  { label: "Mọi điểm", value: 0 },
  { label: "6+", value: 6 },
  { label: "7+", value: 7 },
  { label: "8+", value: 8 },
];

const VOTE_COUNT_OPTIONS: Array<{ label: string; value: TmdbVoteCountThreshold }> = [
  { label: "Mọi vote", value: 0 },
  { label: "100+", value: 100 },
  { label: "500+", value: 500 },
  { label: "1000+", value: 1000 },
];

const DEFAULT_TIME_WINDOW: TmdbTimeWindow = "week";
const DEFAULT_SORT_BY: TmdbRankingSort = "popularity.desc";
const DEFAULT_RATING: TmdbRatingThreshold = 0;
const DEFAULT_VOTE_COUNT: TmdbVoteCountThreshold = 0;
const CACHE_PREFIX = "tmdb_ranking_v5_";
const CACHE_TTL = 30 * 60 * 1000;

function cacheKey(filters: {
  mediaType: TmdbMediaType;
  timeWindow: TmdbTimeWindow;
  region: string;
  year: number;
  sortBy: TmdbRankingSort;
  genreId: string;
  rating: TmdbRatingThreshold;
  voteCount: TmdbVoteCountThreshold;
}) {
  return [
    CACHE_PREFIX,
    filters.mediaType,
    filters.timeWindow,
    filters.region || "global",
    filters.year || "all-years",
    filters.sortBy,
    filters.genreId || "all-genres",
    filters.rating || "all-ratings",
    filters.voteCount || "all-votes",
  ].join("_");
}

function loadCache(key: string): TmdbMovie[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt: number; items: TmdbMovie[] };
    if (Date.now() - parsed.updatedAt > CACHE_TTL) return null;
    return parsed.items;
  } catch { return null; }
}

function saveCache(key: string, items: TmdbMovie[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ updatedAt: Date.now(), items }));
  } catch { /* bỏ qua */ }
}

function rankingChipClass(active: boolean) {
  return `cp-chip cp-ranking-filter-chip ${active ? "is-active" : ""}`;
}

export function RankingPage() {
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const [desktopActiveTab, setDesktopActiveTab] = useState<TmdbMediaType>("all");
  const [desktopRegion, setDesktopRegion] = useState("");
  const [desktopYear, setDesktopYear] = useState(0);
  const [desktopTimeWindow, setDesktopTimeWindow] = useState<TmdbTimeWindow>(DEFAULT_TIME_WINDOW);
  const [desktopSortBy, setDesktopSortBy] = useState<TmdbRankingSort>(DEFAULT_SORT_BY);
  const [desktopGenreId, setDesktopGenreId] = useState("");
  const [desktopRating, setDesktopRating] = useState<TmdbRatingThreshold>(DEFAULT_RATING);
  const [desktopVoteCount, setDesktopVoteCount] = useState<TmdbVoteCountThreshold>(DEFAULT_VOTE_COUNT);
  const [moviesByType, setMoviesByType] = useState<Record<TmdbMediaType, TmdbMovie[]>>({ all: [], movie: [], tv: [] });
  const [loadingTypes, setLoadingTypes] = useState<Set<TmdbMediaType>>(new Set<TmdbMediaType>(["all", "movie", "tv"]));
  const [error, setError] = useState<string | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [translatedOverviews, setTranslatedOverviews] = useState<Record<number, string>>({});
  const [rankingFiltersOpen, setRankingFiltersOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { session, patchSession } = useAndroidDiscoverySession(Boolean(isAndroidCompact), {
    sourceKind: "ranking",
    rankingMediaType: "all",
    rankingRegion: "",
    rankingYear: 0,
    rankingTimeWindow: DEFAULT_TIME_WINDOW,
    rankingSortBy: DEFAULT_SORT_BY,
    rankingGenreId: "",
    rankingRating: DEFAULT_RATING,
    rankingVoteCount: DEFAULT_VOTE_COUNT,
  }, location.key);
  const activeTab = isAndroidCompact ? session.rankingMediaType : desktopActiveTab;
  const region = isAndroidCompact ? session.rankingRegion : desktopRegion;
  const year = isAndroidCompact ? session.rankingYear : desktopYear;
  const timeWindow = isAndroidCompact ? session.rankingTimeWindow : desktopTimeWindow;
  const sortBy = isAndroidCompact ? session.rankingSortBy : desktopSortBy;
  const genreId = isAndroidCompact ? session.rankingGenreId : desktopGenreId;
  const rating = isAndroidCompact ? session.rankingRating : desktopRating;
  const voteCount = isAndroidCompact ? session.rankingVoteCount : desktopVoteCount;
  const hasCustomFilters = Boolean(
    activeTab !== "all" ||
    region ||
    year ||
    timeWindow !== DEFAULT_TIME_WINDOW ||
    sortBy !== DEFAULT_SORT_BY ||
    genreId ||
    rating ||
    voteCount
  );
  const activeFilterCount = [activeTab !== "all", Boolean(region), Boolean(year), timeWindow !== DEFAULT_TIME_WINDOW, sortBy !== DEFAULT_SORT_BY, Boolean(genreId), Boolean(rating), Boolean(voteCount)]
    .filter(Boolean).length;

  useOverlayLayer(Boolean(isAndroidCompact && rankingFiltersOpen), () => setRankingFiltersOpen(false));
  useAndroidBackHandler(Boolean(isAndroidCompact), () => {
    return navigateBackWithFallback(navigate, "/xep-hang", {
      currentHref: getLocationHref(location),
      returnUnhandledWhenFallbackMatchesCurrent: true,
    });
  });

  useEffect(() => {
    if (!rankingFiltersOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [rankingFiltersOpen]);

  const patchRankingFilter = (patch: Partial<{
    mediaType: TmdbMediaType;
    timeWindow: TmdbTimeWindow;
    region: string;
    year: number;
    sortBy: TmdbRankingSort;
    genreId: string;
    rating: TmdbRatingThreshold;
    voteCount: TmdbVoteCountThreshold;
  }>) => {
    if (isAndroidCompact) {
      patchSession({
        ...(patch.mediaType !== undefined ? { rankingMediaType: patch.mediaType } : {}),
        ...(patch.timeWindow !== undefined ? { rankingTimeWindow: patch.timeWindow } : {}),
        ...(patch.region !== undefined ? { rankingRegion: patch.region } : {}),
        ...(patch.year !== undefined ? { rankingYear: patch.year } : {}),
        ...(patch.sortBy !== undefined ? { rankingSortBy: patch.sortBy } : {}),
        ...(patch.genreId !== undefined ? { rankingGenreId: patch.genreId } : {}),
        ...(patch.rating !== undefined ? { rankingRating: patch.rating } : {}),
        ...(patch.voteCount !== undefined ? { rankingVoteCount: patch.voteCount } : {}),
      });
      return;
    }

    if (patch.mediaType !== undefined) setDesktopActiveTab(patch.mediaType);
    if (patch.timeWindow !== undefined) setDesktopTimeWindow(patch.timeWindow);
    if (patch.region !== undefined) setDesktopRegion(patch.region);
    if (patch.year !== undefined) setDesktopYear(patch.year);
    if (patch.sortBy !== undefined) setDesktopSortBy(patch.sortBy);
    if (patch.genreId !== undefined) setDesktopGenreId(patch.genreId);
    if (patch.rating !== undefined) setDesktopRating(patch.rating);
    if (patch.voteCount !== undefined) setDesktopVoteCount(patch.voteCount);
  };

  const clearRankingFilters = () => {
    patchRankingFilter({
      mediaType: "all",
      timeWindow: DEFAULT_TIME_WINDOW,
      region: "",
      year: 0,
      sortBy: DEFAULT_SORT_BY,
      genreId: "",
      rating: DEFAULT_RATING,
      voteCount: DEFAULT_VOTE_COUNT,
    });
  };

  const refreshRanking = () => {
    setTranslatedOverviews({});
    setRefreshNonce((value) => value + 1);
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingTypes(new Set<TmdbMediaType>(["all", "movie", "tv"]));
    setMoviesByType({ all: [], movie: [], tv: [] });
    setError(null);
    setPartialWarning(null);

    async function loadTab(mediaType: TmdbMediaType) {
      const filters = { mediaType, timeWindow, region, year, sortBy, genreId, rating, voteCount };
      const key = cacheKey(filters);
      const cached = refreshNonce === 0 ? loadCache(key) : null;
      if (cached) {
        if (!cancelled) {
          setMoviesByType((prev) => ({ ...prev, [mediaType]: cached }));
          setLoadingTypes((prev) => { const next = new Set(prev); next.delete(mediaType); return next; });
        }
        return;
      }

      try {
        const items = await getTmdbRanking(filters);
        if (!cancelled) {
          saveCache(key, items);
          setMoviesByType((prev) => ({ ...prev, [mediaType]: items }));
        }
      } catch (err) {
        if (!cancelled) {
          if (err instanceof TmdbPartialRankingError) {
            setPartialWarning(err.message);
            setMoviesByType((prev) => ({ ...prev, [mediaType]: err.partialResults }));
          } else {
            setError(err instanceof Error ? err.message : "Không tải được dữ liệu");
          }
        }
      } finally {
        if (!cancelled) setLoadingTypes((prev) => { const next = new Set(prev); next.delete(mediaType); return next; });
      }
    }

    const types: TmdbMediaType[] = ["all", "movie", "tv"];
    types.forEach((t) => loadTab(t));

    return () => { cancelled = true; };
  }, [genreId, rating, refreshNonce, region, sortBy, timeWindow, voteCount, year]);

  function handleSearch(movie: TmdbMovie) {
    resolveTmdbMovieHref(movie)
      .then((href) => navigate(href))
      .catch(() => navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`));
  }

  const isLoading = loadingTypes.has(activeTab);
  const movies = moviesByType[activeTab];
  useEffect(() => {
    let cancelled = false;
    const candidates = movies.slice(0, 12).filter((movie) => movie.overview?.trim());
    if (candidates.length === 0) return;

    Promise.all(
      candidates.map(async (movie) => {
        const translated = await translateToVietnamese(normalizeDescription(movie.overview));
        return [movie.id, translated] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        setTranslatedOverviews((prev) => {
          const next = { ...prev };
          entries.forEach(([id, text]) => {
            if (text) {
              next[id] = text;
            }
          });
          return next;
        });
      })
      .catch(() => {
        // Bỏ qua lỗi dịch để không chặn bảng xếp hạng.
      });

    return () => {
      cancelled = true;
    };
  }, [movies]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
      {!isAndroidCompact && (
        <div className="cp-reveal mb-12 sm:mb-14">
          <p className="cp-eyebrow mb-2">Xu hướng tuần này</p>
          <h1 className="cp-title-page">Phim đang hot</h1>
          <p className="cp-subtitle mt-1">Dữ liệu từ TMDB · Nhấp vào poster để tìm trong ứng dụng.</p>
        </div>
      )}

      {isAndroidCompact && (
        <header className="cp-android-ranking__header cp-reveal">
          <div>
            <p className="cp-android-ranking__eyebrow">TMDB · CẬP NHẬT LIÊN TỤC</p>
            <h1>Bảng xếp hạng</h1>
          </div>
          <span>{movies.length} phim</span>
        </header>
      )}

      {isAndroidCompact && (
        <button type="button" className="cp-ranking-filter-trigger cp-reveal" onClick={() => setRankingFiltersOpen(true)}>
          <span className="material-symbols-outlined" aria-hidden="true">tune</span>
          <span>
            <strong>Bộ lọc bảng xếp hạng</strong>
            <small>{activeFilterCount ? `${activeFilterCount} tùy chọn đang áp dụng` : "Toàn cầu · Tuần · Phổ biến"}</small>
          </span>
          <span className="cp-ranking-filter-trigger__count">{activeFilterCount || "Mặc định"}</span>
        </button>
      )}

      {isAndroidCompact && rankingFiltersOpen && (
        <div className="cp-ranking-filter-backdrop" role="presentation" onClick={() => setRankingFiltersOpen(false)} />
      )}

      <div
        className={isAndroidCompact ? `cp-ranking-filter-overlay ${rankingFiltersOpen ? "is-open" : ""}` : "cp-reveal cp-panel mb-8 p-4"}
        style={{ animationDelay: "40ms" }}
        role={isAndroidCompact ? "dialog" : undefined}
        aria-modal={isAndroidCompact ? true : undefined}
        aria-label={isAndroidCompact ? "Bộ lọc bảng xếp hạng" : undefined}
        aria-hidden={isAndroidCompact ? !rankingFiltersOpen : undefined}
      >
        {isAndroidCompact && (
          <div className="cp-ranking-filter-overlay__head">
            <div>
              <p className="cp-eyebrow">Tùy chỉnh dữ liệu</p>
              <h2>Bộ lọc bảng xếp hạng</h2>
            </div>
            <button type="button" onClick={() => setRankingFiltersOpen(false)} aria-label="Đóng bộ lọc bảng xếp hạng">
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          </div>
        )}
        {/* Tabs loại phim */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Lọc theo loại phim">
          {TABS.map((tab) => (
            <button
              key={tab.mediaType}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.mediaType}
              onClick={() => patchRankingFilter({ mediaType: tab.mediaType })}
              className={`cp-btn transition ${activeTab === tab.mediaType
                ? "cp-btn-primary"
                : "cp-btn-ghost"
                }`}
            >
              {tab.label}
            </button>
          ))}
          </div>
          {hasCustomFilters && (
            <button type="button" onClick={clearRankingFilters} className="cp-btn cp-btn-ghost text-xs">
              Xóa lọc
            </button>
          )}
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Thời gian:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc xu hướng theo thời gian">
            {TIME_WINDOWS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => patchRankingFilter({ timeWindow: item.value })}
                aria-pressed={timeWindow === item.value}
                className={rankingChipClass(timeWindow === item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Sắp xếp:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sắp xếp xu hướng">
            {SORT_OPTIONS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => patchRankingFilter({ sortBy: item.value })}
                aria-pressed={sortBy === item.value}
                className={rankingChipClass(sortBy === item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bộ lọc quốc gia */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Quốc gia:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo quốc gia">
            {TMDB_REGIONS.map((r) => (
              <button
                key={r.code}
                type="button"
                onClick={() => patchRankingFilter({ region: r.code })}
                aria-pressed={region === r.code}
                className={rankingChipClass(region === r.code)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Thể loại:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo thể loại TMDB">
            {TMDB_GENRES.map((genre) => (
              <button
                key={genre.id || "all-genres"}
                type="button"
                onClick={() => patchRankingFilter({ genreId: genre.id })}
                aria-pressed={genreId === genre.id}
                className={rankingChipClass(genreId === genre.id)}
              >
                {genre.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bộ lọc năm */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Năm:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo năm">
            <button
              type="button"
              onClick={() => patchRankingFilter({ year: 0 })}
              aria-pressed={year === 0}
              className={rankingChipClass(year === 0)}
            >
              Tất cả
            </button>
            {TMDB_YEARS.slice(0, 8).map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => patchRankingFilter({ year: y })}
                aria-pressed={year === y}
                className={rankingChipClass(year === y)}
              >
                {y}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Điểm:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo điểm TMDB">
            {RATING_OPTIONS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => patchRankingFilter({ rating: item.value })}
                aria-pressed={rating === item.value}
                className={rankingChipClass(rating === item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Lượt vote:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo lượt vote TMDB">
            {VOTE_COUNT_OPTIONS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => patchRankingFilter({ voteCount: item.value })}
                aria-pressed={voteCount === item.value}
                className={rankingChipClass(voteCount === item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        {isAndroidCompact && (
          <div className="cp-ranking-filter-overlay__footer">
            <button type="button" className="cp-btn cp-btn-primary w-full justify-center" onClick={() => setRankingFiltersOpen(false)}>
              Xong
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="cp-reveal mb-6 flex flex-wrap items-center gap-3" style={{ animationDelay: "70ms" }}>
          <p className="cp-error">{error}</p>
          <button type="button" onClick={refreshRanking} className="cp-btn cp-btn-ghost text-xs">
            Làm mới bảng xếp hạng
          </button>
        </div>
      )}

      {!error && partialWarning && (
        <div className="cp-reveal mb-6 flex flex-wrap items-center gap-3" style={{ animationDelay: "70ms" }}>
          <p className="cp-error">{partialWarning}</p>
          <button type="button" onClick={refreshRanking} className="cp-btn cp-btn-ghost text-xs">
            Làm mới bảng xếp hạng
          </button>
        </div>
      )}

      {isLoading ? (
        <LoadingSkeleton rows={5} className="mb-3" />
      ) : isAndroidCompact ? (
        <AndroidRankingList movies={movies} translatedOverviews={translatedOverviews} onSelect={handleSearch} />
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
          {movies.map((movie, index) => {
            const title = getTmdbTitle(movie);
            const releaseYear = (movie.release_date || movie.first_air_date || "").slice(0, 4);
            return (
              <button
                key={movie.id}
                type="button"
                onClick={() => handleSearch(movie)}
                className="cp-reveal cp-android-profile-card-effect group rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cinema-accent"
                style={{ animationDelay: `${60 + index * 30}ms` }}
                aria-label={`Tìm phim ${title}`}
              >
                {/* Poster */}
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-[var(--cp-layer-2)]">
                  {movie.poster_path ? (
                    <img
                      src={getTmdbPosterUrl(movie.poster_path, "w300")}
                      alt={title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="h-full w-full" />
                  )}
                  {/* Hover overlay */}
                    <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/20 to-transparent p-2.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                      <p className="text-[10px] font-bold text-yellow-400">★ {movie.vote_average.toFixed(1)}</p>
                      {movie.overview && (
                      <p className="mt-1 line-clamp-3 text-[9px] leading-snug text-slate-200">{translatedOverviews[movie.id] || normalizeDescription(movie.overview)}</p>
                    )}
                    <span className="mt-2 block rounded-lg bg-cinema-accent py-1 text-center text-[9px] font-bold uppercase tracking-wide text-white">
                      Tìm kiếm
                    </span>
                  </div>
                </div>

                {/* Title + meta */}
                <div className="mt-2 px-0.5">
                  <p className="line-clamp-2 text-[0.75rem] font-semibold leading-snug text-white transition group-hover:text-cinema-accentSoft">
                    {title}
                  </p>
                  <p className="mt-0.5 text-[0.68rem] text-slate-500">
                    {movie.media_type === "movie" ? "Phim lẻ" : "Series"}
                    {releaseYear && ` · ${releaseYear}`}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
