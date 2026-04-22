import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { HOME_LOCAL_RANKING_LIMIT, HOME_PREMIUM_FEATURES, HOME_QUICK_LINKS, HOME_REGION_BUTTON_CLASS, HOME_TRENDING_PREVIEW_LIMIT, UI_CLASSNAMES } from "../lib/ui-config";
import { decodeUnicode, getPosterUrl, getTmdbPosterUrl, getTmdbTitle, getTmdbTrending, TMDB_REGIONS, type TmdbMovie } from "../services/api";
import { getContinueWatching, getFavorites, onLibraryUpdated, toggleFavorite, type ContinueWatchingItem } from "../services/library";
import { getTopViewedMovies, onTrendingUpdated, type TrendingMovie } from "../services/trending";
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
  const [localRanking, setLocalRanking] = useState<TrendingMovie[]>([]);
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
      const normalized = items.slice(0, 12);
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
    const syncRanking = () => setLocalRanking(getTopViewedMovies(HOME_LOCAL_RANKING_LIMIT));
    syncRanking();
    return onTrendingUpdated(syncRanking);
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

        <section className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "110ms" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-semibold text-slate-100">Xu hướng quốc tế</h3>
              <p className="mt-1 text-xs text-slate-400">Dữ liệu từ TMDB, phù hợp để khám phá phim đang nổi bật theo khu vực và định dạng.</p>
            </div>
            <div className={`flex items-center gap-2 rounded-xl p-1 ${UI_CLASSNAMES.segmented}`}>
              <button
                type="button"
                onClick={() => setTrendingType("tv")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${trendingType === "tv" ? "bg-[linear-gradient(135deg,#b90d16,#e50914_52%,#ff5252)] text-white" : "text-slate-400 hover:text-slate-200"}`}
              >
                SERIES
              </button>
              <button
                type="button"
                onClick={() => setTrendingType("movie")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${trendingType === "movie" ? "bg-[linear-gradient(135deg,#b90d16,#e50914_52%,#ff5252)] text-white" : "text-slate-400 hover:text-slate-200"}`}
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
              {Array.from({ length: 6 }).map((_, index) => (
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

              <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Xếp hạng trên CyPhim</h4>
                    <p className="mt-1 text-[11px] text-slate-500">Dựa trên lượt xem thực tế trong ứng dụng của bạn, không dùng lại danh sách TMDB ở trên.</p>
                  </div>
                  <span className="text-[11px] text-slate-500">Top {localRanking.length}</span>
                </div>
                {localRanking.length === 0 ? (
                  <div className={`rounded-xl p-4 text-sm text-slate-400 ${UI_CLASSNAMES.cardMuted}`}>
                    Chưa có đủ lượt xem trong ứng dụng để lập bảng xếp hạng. Hãy mở vài phim để CyPhim tự xây xếp hạng riêng cho bạn.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {localRanking.map((movie, index) => (
                      <button
                        key={`ranking_${movie.slug}`}
                        type="button"
                        onClick={() => navigate(`/phim/${movie.slug}`)}
                        className={`cp-reveal group flex items-center gap-3 rounded-xl p-3 text-left transition hover:border-white/20 hover:bg-white/[0.05] ${UI_CLASSNAMES.card}`}
                        style={{ animationDelay: `${180 + index * 25}ms` }}
                      >
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${index === 0
                          ? "bg-yellow-500 text-black"
                          : index === 1
                            ? "bg-slate-300 text-black"
                            : index === 2
                              ? "bg-amber-600 text-white"
                              : "bg-white/10 text-slate-300"
                          }`}>
                          {index + 1}
                        </span>
                        <div className={`h-16 w-11 shrink-0 overflow-hidden rounded-lg ${UI_CLASSNAMES.mediaSurface}`}>
                          {movie.posterUrl ? (
                            <img
                              src={movie.posterUrl}
                              alt={movie.name}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full bg-white/5" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-white transition group-hover:text-[#ff5a5a]">
                            {movie.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-400">
                            {movie.episode ? `Tập gần nhất: ${movie.episode}` : "Phim được xem nhiều"}
                            {movie.year && <> • {movie.year}</>}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-bold text-yellow-400">{movie.totalViews} lượt</p>
                          <p className="text-[10px] text-slate-500">{movie.viewCount} lượt gần đây</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {continueItems.length > 0 && (
          <section className={`cp-reveal p-4 ${UI_CLASSNAMES.sectionPanel}`} style={{ animationDelay: "145ms" }}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-100">▶ Xem tiếp</h3>
              <Link to="/lich-su" className="text-xs font-medium text-slate-400 transition hover:text-[#ff8d8d]">Xem tất cả</Link>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2">
              {continueItems.map((item) => {
                const progress = item.duration > 0 ? Math.round((item.currentTime / item.duration) * 100) : 0;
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
                    className={`group flex-shrink-0 w-36 overflow-hidden rounded-xl transition hover:border-[#ff6a6a]/45 ${UI_CLASSNAMES.card}`}
                  >
                    <div className={`relative aspect-[2/3] overflow-hidden ${UI_CLASSNAMES.mediaSurface}`}>
                      {poster ? (
                        <img src={poster} alt={item.movieName} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-slate-500">Không có ảnh</div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10">
                        <div className="h-full bg-[#e50914] transition-all" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                    <div className="p-2">
                      <p className="line-clamp-2 text-xs font-semibold text-slate-100">{item.movieName}</p>
                      <p className="mt-0.5 text-[10px] text-slate-400">{item.episodeName}</p>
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
