import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { HOME_QUICK_LINKS, HOME_REGION_BUTTON_CLASS, HOME_TRENDING_PREVIEW_LIMIT, UI_CLASSNAMES } from "../lib/ui-config";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import {
  decodeUnicode,
  getPosterUrl,
  getTmdbPosterUrl,
  getTmdbTitle,
  getTmdbTrending,
  TMDB_REGIONS,
  type TmdbMovie,
} from "../services/api";
import { getContinueWatching, getFavorites, onLibraryUpdated, toggleFavorite, type ContinueWatchingItem } from "../services/library";
import type { Movie } from "../types/movie";

type TrendingType = "tv" | "movie";

const TRENDING_CACHE_PREFIX = "home_trending_v1";
const TRENDING_CACHE_TTL = 30 * 60 * 1000;

const QUICK_REGIONS = TMDB_REGIONS.filter((region) => ["", "VN", "US", "KR", "JP"].includes(region.code));

function readTrendingCache(key: string): TmdbMovie[] | null {
  return readRuntimeCache<TmdbMovie[]>(`${TRENDING_CACHE_PREFIX}_${key}`, TRENDING_CACHE_TTL);
}

function writeTrendingCache(key: string, items: TmdbMovie[]) {
  writeRuntimeCache(`${TRENDING_CACHE_PREFIX}_${key}`, items);
}

export function HomePage() {
  useEpisodeTrackerSnapshot();
  const [favorites, setFavorites] = useState<Movie[]>([]);
  const [continueItems, setContinueItems] = useState<ContinueWatchingItem[]>([]);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [trendingType, setTrendingType] = useState<TrendingType>("tv");
  const [region, setRegion] = useState("");
  const [trending, setTrending] = useState<TmdbMovie[]>([]);
  const [isTrendingLoading, setIsTrendingLoading] = useState(false);
  const [trendingError, setTrendingError] = useState("");
  const navigate = useNavigate();

  const loadLibrary = () => {
    setFavorites(getFavorites().slice(0, 6));
    setContinueItems(getContinueWatching().slice(0, 6));
  };

  const loadTrending = async (nextType: TrendingType, nextRegion: string) => {
    setIsTrendingLoading(true);
    setTrendingError("");

    const cacheKey = `${nextType}_${nextRegion || "global"}`;
    const cached = readTrendingCache(cacheKey);
    if (cached) {
      setTrending(cached);
      setIsTrendingLoading(false);
      return;
    }

    try {
      const items = await getTmdbTrending(nextType, "week", nextRegion);
      const normalized = items.slice(0, HOME_TRENDING_PREVIEW_LIMIT);
      setTrending(normalized);
      writeTrendingCache(cacheKey, normalized);
    } catch (error) {
      setTrending([]);
      setTrendingError(error instanceof Error ? error.message : "Không thể tải danh sách phim xu hướng");
    } finally {
      setIsTrendingLoading(false);
    }
  };

  useEffect(() => {
    loadLibrary();
    return onLibraryUpdated(loadLibrary);
  }, []);

  useEffect(() => {
    loadTrending(trendingType, region).catch(() => {
      // Không chặn render nếu lỗi promise ngoài ý muốn
    });
  }, [trendingType, region]);

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchKeyword.trim();
    if (!trimmed) return;
    navigate(`/tim-kiem?keyword=${encodeURIComponent(trimmed)}`);
  };

  const trendingRows = useMemo(() => trending.slice(0, HOME_TRENDING_PREVIEW_LIMIT), [trending]);

  const regionButtonClass = (value: string) =>
    `rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${region === value
      ? HOME_REGION_BUTTON_CLASS.active
      : HOME_REGION_BUTTON_CLASS.idle
    }`;

  const getContinuePoster = (item: ContinueWatchingItem): string => {
    if (item.posterUrl) return item.posterUrl;
    const fallbackMovie = getFavorites().find((movie) => movie.slug === item.movieSlug);
    return fallbackMovie ? getPosterUrl(fallbackMovie) : "";
  };

  const getWatchProgress = (item: ContinueWatchingItem): number => {
    if (!item.duration) return 0;
    return Math.max(0, Math.min(100, Math.round((item.currentTime / item.duration) * 100)));
  };

  const formatUpdatedTime = (updatedAt: number): string => {
    const elapsedMs = Date.now() - updatedAt;
    const elapsedMinutes = Math.max(1, Math.floor(elapsedMs / (1000 * 60)));
    if (elapsedMinutes < 60) return `${elapsedMinutes} phút trước`;
    const elapsedHours = Math.floor(elapsedMinutes / 60);
    if (elapsedHours < 24) return `${elapsedHours} giờ trước`;
    const elapsedDays = Math.floor(elapsedHours / 24);
    return `${elapsedDays} ngày trước`;
  };

  const formatTime = (seconds: number): string => {
    const safe = Math.max(0, Math.floor(seconds));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="w-full">

      {/* ═══════════════════════════════════════════════════════════
          HERO — full-bleed cinematic, dominates the page
      ═══════════════════════════════════════════════════════════ */}
      <div className="cp-home-hero cp-reveal">
        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 py-20 sm:px-10 sm:py-28 lg:py-36">
          <p className="cp-eyebrow">Dành cho bạn</p>

          <h1 className="cp-title-hero mt-5 max-w-2xl">
            Xem phim không giới hạn.<br className="hidden sm:block" />
            Mọi lúc, mọi nơi.
          </h1>

          <p className="mt-5 max-w-lg text-[0.95rem] leading-relaxed text-slate-400">
            Hàng nghìn bộ phim và series — hành động, tình cảm, hoạt hình quốc tế.
            Tiếp tục xem dở hay khám phá điều mới.
          </p>

          {/* Search — prominent, lives inside hero */}
          <form onSubmit={onSearch} className="mt-10 max-w-lg">
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 text-sm">🔍</span>
                <input
                  value={searchKeyword}
                  onChange={(event) => setSearchKeyword(event.target.value)}
                  className="cp-input h-13 pl-12 pr-4"
                  placeholder="Tìm phim, diễn viên, thể loại..."
                  aria-label="Tìm phim"
                />
              </div>
              <button
                type="button"
                onClick={() => navigate("/tim-kiem")}
                className="cp-btn cp-btn-ghost shrink-0"
              >
                Nâng cao
              </button>
            </div>
          </form>

          {/* Genre quick links — subordinate, small */}
          <div className="mt-6 flex flex-wrap gap-2">
            {HOME_QUICK_LINKS.map((chip) => (
              <Link key={chip.href} to={chip.href} className="cp-chip">
                {chip.label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════
          CONTENT — calm, air between sections does the work
      ═══════════════════════════════════════════════════════════ */}
      <div className="mx-auto w-full max-w-7xl space-y-20 px-6 py-20 sm:px-10">
        {/* ── XU HƯỚNG QUỐC TẾ ─────────────────────────────────── */}
        <section id="xu-huong-quoc-te" className="cp-reveal" style={{ animationDelay: "60ms" }}>
          <div className="cp-section-header">
            <div>
              <h2 className="cp-title-section">Xu hướng quốc tế</h2>
              <p className="mt-1 text-xs text-slate-500">Phim đang nổi bật theo khu vực — dữ liệu TMDB</p>
            </div>
            <div className={`flex items-center gap-1 rounded-lg p-1 ${UI_CLASSNAMES.segmented}`}>
              <button
                type="button"
                onClick={() => setTrendingType("tv")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${trendingType === "tv" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                Series
              </button>
              <button
                type="button"
                onClick={() => setTrendingType("movie")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${trendingType === "movie" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                Phim lẻ
              </button>
            </div>
          </div>

          <div className="mb-6 flex flex-wrap gap-2">
            {QUICK_REGIONS.map((item) => (
              <button key={item.code || "global"} type="button" onClick={() => setRegion(item.code)} className={regionButtonClass(item.code)}>
                {item.label}
              </button>
            ))}
          </div>

          {trendingError && <p className="text-sm text-rose-400">{trendingError}</p>}

          {isTrendingLoading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {Array.from({ length: HOME_TRENDING_PREVIEW_LIMIT }).map((_, index) => (
                <div key={index} className="h-[76px] animate-pulse rounded-xl bg-white/[0.03]" />
              ))}
            </div>
          ) : (
            <div className="grid gap-0.5 xl:grid-cols-2">
              {trendingRows.map((movie, index) => (
                <button
                  key={movie.id}
                  type="button"
                  onClick={() => navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`)}
                  className="cp-reveal group flex items-center gap-4 rounded-xl px-3 py-3 text-left transition-colors hover:bg-white/[0.05]"
                  style={{ animationDelay: `${80 + index * 22}ms` }}
                >
                  {/* Rank number */}
                  <span className="w-6 shrink-0 text-center text-[11px] font-bold tabular-nums text-slate-600">
                    {index + 1}
                  </span>
                  <div className="h-[72px] w-[52px] shrink-0 overflow-hidden rounded-lg bg-[#1b2130]">
                    {movie.poster_path ? (
                      <img src={getTmdbPosterUrl(movie.poster_path, "w300")} alt={getTmdbTitle(movie)} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[9px] text-slate-600">N/A</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-[0.875rem] font-semibold leading-snug text-slate-100 group-hover:text-white">{getTmdbTitle(movie)}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{movie.media_type === "tv" ? "Series" : "Phim lẻ"}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-amber-400/60">★ {movie.vote_average.toFixed(1)}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* ── XEM TIẾP ─────────────────────────────────────────── */}
        {continueItems.length > 0 && (
          <section id="xem-tiep-chi-tiet" className="cp-reveal" style={{ animationDelay: "80ms" }}>
            <div className="cp-section-header">
              <h2 className="cp-title-section">Xem tiếp</h2>
              <Link to="/lich-su" className="cp-section-link">Xem tất cả →</Link>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {continueItems.map((item) => {
                const progress = getWatchProgress(item);
                const poster = getContinuePoster(item);
                const tracker = getEpisodeTrackerEntry(item.movieSlug);
                const hasNewEpisode = Boolean(tracker?.hasNewEpisode);
                const params = new URLSearchParams({
                  movieSlug: item.movieSlug,
                  movieName: item.movieName,
                  episodeName: item.episodeName,
                  episodeSlug: item.episodeSlug || "",
                  posterUrl: poster,
                  resumeAt: String(Math.floor(item.currentTime))
                });
                return (
                  <Link
                    key={`${item.movieSlug}_${item.episodeName}`}
                    to={`/player?${params.toString()}`}
                    className="group flex gap-4 rounded-xl p-3.5 transition-colors hover:bg-white/[0.05]"
                  >
                    <div className="relative h-[96px] w-[66px] shrink-0 overflow-hidden rounded-lg bg-[#1b2130]">
                      {poster ? (
                        <img src={poster} alt={item.movieName} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-slate-600">—</div>
                      )}
                      {/* Progress bar over poster */}
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
                        <div className="h-full bg-[#e50914]" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 py-0.5">
                      <p className="line-clamp-2 text-[0.875rem] font-semibold leading-snug text-slate-100 group-hover:text-white">{item.movieName}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <p className="text-xs text-slate-500">{item.episodeName}</p>
                        {hasNewEpisode && tracker?.lastKnownEpisode && (
                          <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                            Tập mới: {decodeUnicode(tracker.lastKnownEpisode)}
                          </span>
                        )}
                      </div>
                      <p className={`mt-1 ${UI_CLASSNAMES.subtleMetaText}`}>
                        {formatUpdatedTime(item.updatedAt)} • Dừng ở {formatTime(item.currentTime)}
                        {item.duration > 0 ? ` / ${formatTime(item.duration)}` : ""}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* ── YÊU THÍCH ────────────────────────────────────────── */}
        <section className="cp-reveal" style={{ animationDelay: "100ms" }}>
          <div className="cp-section-header">
            <h2 className="cp-title-section">Yêu thích</h2>
            <Link to="/danh-sach-xem" className="cp-section-link">Danh sách xem →</Link>
          </div>

          {favorites.length === 0 ? (
            <div className="rounded-xl bg-[#151922] py-14 text-center">
              <p className="text-sm text-slate-500">Bạn chưa có phim yêu thích nào.</p>
              <Link to="/tim-kiem" className="cp-btn cp-btn-primary mt-5 inline-flex text-xs">
                Khám phá phim ngay
              </Link>
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {favorites.map((movie, index) => {
                const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
                return (
                  <article key={movie.slug} className="cp-reveal group" style={{ animationDelay: `${120 + index * 40}ms` }}>
                    <div className="aspect-[16/9] overflow-hidden rounded-xl bg-[#1b2130]">
                      <img src={getPosterUrl(movie)} alt={title} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03] group-hover:brightness-110" />
                    </div>
                    <div className="mt-3.5 space-y-2.5">
                      <p className="line-clamp-1 text-[0.875rem] font-semibold text-slate-100">{title}</p>
                      <div className="flex gap-2">
                        <Link to={`/phim/${movie.slug}`} className="cp-btn cp-btn-primary flex-1 text-xs">
                          Xem ngay
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            toggleFavorite(movie);
                            loadLibrary();
                          }}
                          className="cp-btn cp-btn-ghost text-xs"
                        >
                          Xóa
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

      </div>
    </div>
  );
}
