import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { decodeUnicode, getPosterUrl, getTmdbPosterUrl, getTmdbTitle, getTmdbTrending, TMDB_REGIONS, type TmdbMovie } from "../services/api";
import { getFavorites, onLibraryUpdated, toggleFavorite } from "../services/library";
import type { Movie } from "../types/movie";

type TrendingType = "tv" | "movie";

const TRENDING_CACHE_PREFIX = "home_trending_v1";
const TRENDING_CACHE_TTL = 30 * 60 * 1000;

const QUICK_REGIONS = TMDB_REGIONS.filter((region) => ["", "VN", "US", "KR", "JP"].includes(region.code));

const premiumFeatures = [
  {
    title: "Danh sách xem cloud",
    description: "Lưu và truy cập danh sách phim mọi lúc trên tài khoản của bạn."
  },
  {
    title: "Đồng bộ thiết bị",
    description: "Chuyển từ desktop sang Android vẫn giữ nguyên trạng thái theo dõi."
  },
  {
    title: "Lưu tiến trình xem",
    description: "Mở lại đúng thời điểm đang xem dở chỉ với một lần chạm."
  }
] as const;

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
  const [searchKeyword, setSearchKeyword] = useState("");
  const [trendingType, setTrendingType] = useState<TrendingType>("tv");
  const [region, setRegion] = useState("");
  const [trending, setTrending] = useState<TmdbMovie[]>([]);
  const [isTrendingLoading, setIsTrendingLoading] = useState(false);
  const [trendingError, setTrendingError] = useState("");
  const navigate = useNavigate();

  const loadLibrary = () => {
    setFavorites(getFavorites().slice(0, 6));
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

  const trendingRows = useMemo(() => trending.slice(0, 10), [trending]);

  const regionButtonClass = (value: string) =>
    `rounded-full border px-3 py-1.5 text-xs font-semibold transition ${region === value
      ? "border-[rgba(229,9,20,0.58)] bg-[rgba(229,9,20,0.2)] text-white"
      : "border-white/10 bg-[#121212] text-slate-300 hover:border-white/20 hover:text-white"
    }`;

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="space-y-4">
        <header className="cp-reveal rounded-2xl border border-white/10 bg-[#0d0d0d] p-4">
          <div className="grid gap-3 xl:grid-cols-[1fr_auto] xl:items-center">
            <form onSubmit={onSearch} className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
              <input
                value={searchKeyword}
                onChange={(event) => setSearchKeyword(event.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#161616] py-3 pl-10 pr-4 text-sm text-slate-100 transition placeholder:text-slate-500 focus:border-[#ff6a6a]/75 focus:bg-[#1b1314]"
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

        <div className="cp-reveal relative overflow-hidden rounded-2xl border border-white/10 bg-[radial-gradient(circle_at_85%_12%,rgba(229,9,20,0.2),transparent_30%),radial-gradient(circle_at_4%_70%,rgba(245,158,11,0.16),transparent_35%),#101010] p-5 lg:p-6" style={{ animationDelay: "40ms" }}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-amber-300">CYPHIM PREMIUM</p>
          <h1 className="mt-3 max-w-2xl text-2xl font-bold leading-tight text-slate-50 lg:text-4xl">Không gian điện ảnh sống động trong từng tập phim</h1>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {premiumFeatures.map((feature, index) => (
              <article
                key={feature.title}
                className="cp-reveal rounded-xl border border-white/10 bg-black/30 p-3 transition hover:border-[#ff6a6a]/45"
                style={{ animationDelay: `${80 + index * 60}ms` }}
              >
                <p className="text-xs font-semibold text-amber-200">{feature.title}</p>
                <p className="mt-1 text-xs text-slate-300">{feature.description}</p>
              </article>
            ))}
          </div>
        </div>

        <section className="cp-reveal rounded-2xl border border-white/10 bg-[#0d0d0d] p-4" style={{ animationDelay: "110ms" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-slate-100">Phim xu hướng</h3>
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#131313] p-1">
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
            <div className="mt-4 grid gap-3 xl:grid-cols-2">
              {trendingRows.map((movie, index) => (
                <button
                  key={movie.id}
                  type="button"
                  onClick={() => navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`)}
                  className="cp-reveal group flex items-center gap-3 rounded-xl border border-white/10 bg-[#121212] p-2.5 text-left transition hover:-translate-y-0.5 hover:border-[#ff6a6a]/45"
                  style={{ animationDelay: `${140 + index * 35}ms` }}
                >
                  <div className="h-20 w-14 overflow-hidden rounded-lg bg-black">
                    {movie.poster_path ? (
                      <img src={getTmdbPosterUrl(movie.poster_path, "w300")} alt={getTmdbTitle(movie)} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                    ) : (
                      <div className="flex h-full items-center justify-center p-2 text-center text-[10px] text-slate-500">Không có ảnh</div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-sm font-semibold text-slate-100">{getTmdbTitle(movie)}</p>
                    <p className="mt-1 text-xs text-slate-400">{movie.media_type === "tv" ? "Series" : "Phim lẻ"}</p>
                    <p className="mt-1 text-xs font-semibold text-amber-300">★ IMDb {movie.vote_average.toFixed(1)}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="cp-reveal rounded-2xl border border-white/10 bg-[#0d0d0d] p-4" style={{ animationDelay: "150ms" }}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-100">Danh sách yêu thích</h3>
            <Link to="/danh-sach-xem" className="text-xs font-medium text-slate-400 transition hover:text-[#ff8d8d]">
              Mở danh sách xem
            </Link>
          </div>

          {favorites.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#111111] p-5 text-center">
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
                  <article key={movie.slug} className="cp-reveal overflow-hidden rounded-xl border border-white/10 bg-[#121212] transition hover:border-white/20" style={{ animationDelay: `${180 + index * 55}ms` }}>
                    <div className="aspect-[16/9] overflow-hidden bg-black">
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
