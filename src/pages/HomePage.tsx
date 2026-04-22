import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { HOME_PREMIUM_FEATURES, HOME_QUICK_LINKS, HOME_REGION_BUTTON_CLASS, HOME_TRENDING_PREVIEW_LIMIT, UI_CLASSNAMES } from "../lib/ui-config";
import { decodeUnicode, getPosterUrl, getTmdbPosterUrl, getTmdbTitle, getTmdbTrending, TMDB_REGIONS, type TmdbMovie } from "../services/api";
import { getContinueWatching, getFavorites, onLibraryUpdated, toggleFavorite, type ContinueWatchingItem } from "../services/library";
import type { Movie } from "../types/movie";

type TrendingType = "tv" | "movie";

const TRENDING_CACHE_PREFIX = "home_trending_v1";
const TRENDING_CACHE_TTL = 30 * 60 * 1000;

const QUICK_REGIONS = TMDB_REGIONS.filter((region) => ["", "VN", "US", "KR", "JP"].includes(region.code));

function readTrendingCache(key: string): TmdbMovie[] | null {
  try {
    const raw = localStorage.getItem(`${TRENDING_CACHE_PREFIX}_${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt: number; items: TmdbMovie[] };
    if (Date.now() - parsed.updatedAt > TRENDING_CACHE_TTL) return null;
    return parsed.items;
  } catch {
    return null;
  }
}

function writeTrendingCache(key: string, items: TmdbMovie[]) {
  try {
    localStorage.setItem(`${TRENDING_CACHE_PREFIX}_${key}`, JSON.stringify({ updatedAt: Date.now(), items }));
  } catch {
    // Không chặn UX nếu localStorage lỗi
  }
}

export function HomePage() {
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
    `rounded-full border px-3 py-1.5 text-xs font-semibold transition ${region === value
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

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="space-y-4">
        <div className="cp-reveal flex flex-wrap gap-2">
          {HOME_QUICK_LINKS.map((chip) => (
            <Link key={chip.href} to={chip.href} className="cp-chip text-xs font-semibold transition hover:border-[#ff6a6a]/60 hover:text-white">
              {chip.label}
            </Link>
          ))}
        </div>

        <header className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`}>
          <div className="grid gap-3 xl:grid-cols-[1fr_auto] xl:items-center">
            <form onSubmit={onSearch} className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
              <input
                value={searchKeyword}
                onChange={(event) => setSearchKeyword(event.target.value)}
                className="cp-input py-3 pl-10 pr-4"
                placeholder="Tìm theo tên phim, diễn viên..."
                aria-label="Tìm phim"
              />
            </form>
            <button
              type="button"
              onClick={() => navigate("/tim-kiem")}
              className="cp-btn cp-btn-ghost"
            >
              🔎 Tìm kiếm nâng cao
            </button>
          </div>
        </header>

        <div className={`cp-reveal relative overflow-hidden p-5 lg:p-6 ${UI_CLASSNAMES.heroPanel}`} style={{ animationDelay: "40ms" }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-300">CYPHIM PREMIUM</p>
          <h1 className="mt-3 max-w-2xl text-2xl font-bold leading-tight text-slate-50 lg:text-4xl">Không gian điện ảnh sống động trong từng tập phim</h1>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {HOME_PREMIUM_FEATURES.map((feature, index) => (
              <article
                key={feature.title}
                className={`cp-reveal rounded-xl p-3 transition hover:border-[#ff6a6a]/45 ${UI_CLASSNAMES.card}`}
                style={{ animationDelay: `${80 + index * 60}ms` }}
              >
                <p className="text-xs font-semibold text-amber-200">{feature.title}</p>
                <p className="mt-1 text-xs text-slate-300">{feature.description}</p>
              </article>
            ))}
          </div>
        </div>

        <section id="xu-huong-quoc-te" className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "110ms" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-slate-100">Xu hướng quốc tế</h3>
              <p className="mt-1 text-xs text-slate-400">Dữ liệu từ TMDB, phù hợp để khám phá phim đang nổi bật theo khu vực và định dạng.</p>
            </div>
            <div className={`flex items-center gap-2 rounded-xl p-1 ${UI_CLASSNAMES.segmented}`}>
              <button
                type="button"
                onClick={() => setTrendingType("tv")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${trendingType === "tv" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                SERIES
              </button>
              <button
                type="button"
                onClick={() => setTrendingType("movie")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${trendingType === "movie" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                PHIM
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK_REGIONS.map((item) => (
              <button key={item.code || "global"} type="button" onClick={() => setRegion(item.code)} className={regionButtonClass(item.code)}>
                {item.label}
              </button>
            ))}
          </div>

          {trendingError && <p className="mt-3 text-sm text-rose-300">{trendingError}</p>}

          {isTrendingLoading ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {Array.from({ length: HOME_TRENDING_PREVIEW_LIMIT }).map((_, index) => (
                <div key={index} className="h-24 animate-pulse rounded-xl bg-white/[0.05]" />
              ))}
            </div>
          ) : (
            <>
              <div className="mt-4 grid gap-3 xl:grid-cols-2">
                {trendingRows.map((movie, index) => (
                  <button
                    key={movie.id}
                    type="button"
                    onClick={() => navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`)}
                    className={`cp-reveal group flex items-center gap-3 rounded-xl p-2.5 text-left transition hover:-translate-y-0.5 hover:border-[#ff6a6a]/45 ${UI_CLASSNAMES.card}`}
                    style={{ animationDelay: `${140 + index * 35}ms` }}
                  >
                    <div className={`h-20 w-14 overflow-hidden rounded-lg ${UI_CLASSNAMES.mediaSurface}`}>
                      {movie.poster_path ? (
                        <img src={getTmdbPosterUrl(movie.poster_path, "w300")} alt={getTmdbTitle(movie)} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      ) : (
                        <div className="flex h-full items-center justify-center p-2 text-center text-[10px] text-slate-500">Không có ảnh</div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-semibold text-slate-100">{getTmdbTitle(movie)}</p>
                      <p className="mt-1 text-xs text-slate-400">{movie.media_type === "tv" ? "Series đang nổi" : "Phim lẻ đang nổi"}</p>
                      <p className="mt-1 text-xs font-semibold text-amber-300">★ IMDb {movie.vote_average.toFixed(1)}</p>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        {continueItems.length > 0 && (
          <section id="xem-tiep-chi-tiet" className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "145ms" }}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">▶ Xem tiếp chi tiết</h3>
              <Link to="/lich-su" className="text-xs font-medium text-slate-400 transition hover:text-[#ff8d8d]">Xem tất cả</Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {continueItems.map((item) => {
                const progress = getWatchProgress(item);
                const poster = getContinuePoster(item);
                const params = new URLSearchParams({
                  embedUrl: item.embedUrl || "",
                  m3u8Url: item.m3u8Url || "",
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
                    className={`group overflow-hidden rounded-xl transition hover:border-[#ff6a6a]/45 ${UI_CLASSNAMES.card}`}
                  >
                    <div className="flex gap-3 p-3">
                      <div className={`relative h-24 w-16 shrink-0 overflow-hidden rounded-lg ${UI_CLASSNAMES.mediaSurface}`}>
                        {poster ? (
                          <img src={poster} alt={item.movieName} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                        ) : (
                          <div className="flex h-full items-center justify-center text-xs text-slate-500">Không có ảnh</div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold text-slate-100">{item.movieName}</p>
                        <p className="mt-1 text-xs text-slate-400">{item.episodeName}</p>
                        <p className={`mt-1 ${UI_CLASSNAMES.subtleMetaText}`}>
                          Cập nhật: {formatUpdatedTime(item.updatedAt)}
                        </p>

                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div className="h-full bg-[#e50914] transition-all" style={{ width: `${progress}%` }} />
                        </div>
                        <div className="mt-1 flex items-center justify-between">
                          <span className="text-[11px] font-medium text-amber-300">{progress}%</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] ${UI_CLASSNAMES.compactInfoCard}`}>
                            {item.currentTime > 0 ? `${Math.floor(item.currentTime / 60)} phút` : "Mới xem"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "150ms" }}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-100">Danh sách yêu thích</h3>
            <Link to="/danh-sach-xem" className="text-xs font-medium text-slate-400 transition hover:text-[#ff8d8d]">
              Mở danh sách xem
            </Link>
          </div>

          {favorites.length === 0 ? (
            <div className={`rounded-xl p-5 text-center ${UI_CLASSNAMES.cardMuted}`}>
              <p className="text-sm text-slate-300">Bạn chưa có phim yêu thích nào.</p>
              <Link to="/tim-kiem" className="cp-btn cp-btn-primary mt-3 inline-flex text-xs">
                Đi tới trang tìm kiếm
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {favorites.map((movie, index) => {
                const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
                return (
                  <article key={movie.slug} className={`cp-reveal overflow-hidden rounded-xl transition hover:border-white/20 ${UI_CLASSNAMES.card}`} style={{ animationDelay: `${180 + index * 55}ms` }}>
                    <div className={`aspect-[16/9] overflow-hidden ${UI_CLASSNAMES.mediaSurface}`}>
                      <img src={getPosterUrl(movie)} alt={title} loading="lazy" className="h-full w-full object-cover transition duration-300 hover:scale-105" />
                    </div>
                    <div className="space-y-3 p-3">
                      <p className="line-clamp-2 text-sm font-semibold text-slate-100">{title}</p>
                      <div className="grid grid-cols-2 gap-2">
                        <Link to={`/phim/${movie.slug}`} className="cp-btn cp-btn-primary text-xs">
                          Xem ngay
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            toggleFavorite(movie);
                            loadLibrary();
                          }}
                          className="rounded-lg border border-white/15 bg-white/[0.03] px-2 py-2 text-xs font-semibold text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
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
    </section>
  );
}
