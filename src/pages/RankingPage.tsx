import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { getTmdbPosterUrl, getTmdbTitle, getTmdbTrending, TMDB_REGIONS, TMDB_YEARS, type TmdbMediaType, type TmdbMovie } from "../services/api";

type Tab = { label: string; mediaType: TmdbMediaType };

const TABS: Tab[] = [
  { label: "Tất cả", mediaType: "all" },
  { label: "Phim lẻ", mediaType: "movie" },
  { label: "Series / TV", mediaType: "tv" },
];

const CACHE_PREFIX = "tmdb_ranking_v3_";
const CACHE_TTL = 30 * 60 * 1000;

function cacheKey(mediaType: TmdbMediaType, region: string) {
  return CACHE_PREFIX + mediaType + "_" + (region || "global");
}

function loadCache(mediaType: TmdbMediaType, region: string): TmdbMovie[] | null {
  try {
    const raw = localStorage.getItem(cacheKey(mediaType, region));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt: number; items: TmdbMovie[] };
    if (Date.now() - parsed.updatedAt > CACHE_TTL) return null;
    return parsed.items;
  } catch { return null; }
}

function saveCache(mediaType: TmdbMediaType, region: string, items: TmdbMovie[]) {
  try {
    localStorage.setItem(cacheKey(mediaType, region), JSON.stringify({ updatedAt: Date.now(), items }));
  } catch { /* bỏ qua */ }
}

export function RankingPage() {
  const [activeTab, setActiveTab] = useState<TmdbMediaType>("all");
  const [region, setRegion] = useState("");
  const [year, setYear] = useState(0);
  const [moviesByType, setMoviesByType] = useState<Record<TmdbMediaType, TmdbMovie[]>>({ all: [], movie: [], tv: [] });
  const [loadingTypes, setLoadingTypes] = useState<Set<TmdbMediaType>>(new Set<TmdbMediaType>(["all", "movie", "tv"]));
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    setLoadingTypes(new Set<TmdbMediaType>(["all", "movie", "tv"]));
    setMoviesByType({ all: [], movie: [], tv: [] });
    setError(null);
    setExpandedId(null);

    async function loadTab(mediaType: TmdbMediaType) {
      const cacheKeyStr = `${mediaType}_${region}_${year}`;
      const cached = loadCache(mediaType, cacheKeyStr);
      if (cached) {
        if (!cancelled) {
          setMoviesByType((prev) => ({ ...prev, [mediaType]: cached }));
          setLoadingTypes((prev) => { const next = new Set(prev); next.delete(mediaType); return next; });
        }
        return;
      }

      try {
        const items = await getTmdbTrending(mediaType, "week", region, year);
        if (!cancelled) {
          saveCache(mediaType, cacheKeyStr, items);
          setMoviesByType((prev) => ({ ...prev, [mediaType]: items }));
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được dữ liệu");
      } finally {
        if (!cancelled) setLoadingTypes((prev) => { const next = new Set(prev); next.delete(mediaType); return next; });
      }
    }

    const types: TmdbMediaType[] = ["all", "movie", "tv"];
    types.forEach((t) => loadTab(t));

    return () => { cancelled = true; };
  }, [region, year]);

  function handleClick(movie: TmdbMovie) {
    if (expandedId === movie.id) {
      setExpandedId(null);
    } else {
      setExpandedId(movie.id);
    }
  }

  function handleSearch(movie: TmdbMovie) {
    navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`);
  }

  const isLoading = loadingTypes.has(activeTab);
  const movies = moviesByType[activeTab];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-reveal mb-4 rounded-2xl border border-white/10 bg-[#0d0d0d] p-4 sm:p-5">
        <h1 className="cp-title-page">🏆 Xếp hạng phim</h1>
        <p className="cp-subtitle mt-1">Phim được yêu thích nhất tuần này từ TMDB. Nhấp để tìm trong ứng dụng.</p>
      </div>

      <div className="cp-reveal mb-4 rounded-2xl border border-white/10 bg-[#0d0d0d] p-3" style={{ animationDelay: "50ms" }}>
        {/* Tabs loại phim */}
        <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label="Lọc theo loại phim">
          {TABS.map((tab) => (
            <button
              key={tab.mediaType}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.mediaType}
              onClick={() => setActiveTab(tab.mediaType)}
              className={`cp-btn transition ${activeTab === tab.mediaType
                ? "cp-btn-primary"
                : "border border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Bộ lọc quốc gia */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Quốc gia:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo quốc gia">
            {TMDB_REGIONS.map((r) => (
              <button
                key={r.code}
                type="button"
                onClick={() => setRegion(r.code)}
                aria-pressed={region === r.code}
                className={`cp-chip cursor-pointer transition ${region === r.code
                  ? "border-[rgba(229,9,20,0.6)] bg-[rgba(229,9,20,0.22)] text-white"
                  : "hover:border-white/25 hover:text-white"
                  }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bộ lọc năm */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Năm:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo năm">
            <button
              type="button"
              onClick={() => setYear(0)}
              aria-pressed={year === 0}
              className={`cp-chip cursor-pointer transition ${year === 0
                ? "border-[rgba(229,9,20,0.6)] bg-[rgba(229,9,20,0.22)] text-white"
                : "hover:border-white/25 hover:text-white"
                }`}
            >
              Tất cả
            </button>
            {TMDB_YEARS.slice(0, 10).map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => setYear(y)}
                aria-pressed={year === y}
                className={`cp-chip cursor-pointer transition ${year === y
                  ? "border-[rgba(229,9,20,0.6)] bg-[rgba(229,9,20,0.22)] text-white"
                  : "hover:border-white/25 hover:text-white"
                  }`}
              >
                {y}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <p className="cp-error mb-4 cp-reveal" style={{ animationDelay: "70ms" }}>{error}</p>
      )}

      {isLoading ? (
        <LoadingSkeleton rows={5} className="mb-3" />
      ) : (
        <div className="flex flex-col gap-3">
          {movies.map((movie, index) => {
            const isExpanded = expandedId === movie.id;
            return (
              <article
                key={movie.id}
                className="cp-panel cp-reveal overflow-hidden transition"
                style={{ animationDelay: `${90 + index * 40}ms` }}
              >
                <button
                  type="button"
                  onClick={() => handleClick(movie)}
                  className="group flex w-full items-center gap-4 p-3 text-left transition hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e50914]"
                  aria-label={`${isExpanded ? "Thu gọn" : "Xem chi tiết"} ${getTmdbTitle(movie)}`}
                  aria-expanded={isExpanded}
                >
                  {/* Rank */}
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${index === 0
                      ? "bg-yellow-500 text-black"
                      : index === 1
                        ? "bg-slate-300 text-black"
                        : index === 2
                          ? "bg-amber-600 text-white"
                          : "bg-white/10 text-slate-300"
                      }`}
                  >
                    {index + 1}
                  </span>

                  {/* Poster */}
                  <div className="h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-[#0c1321]">
                    {movie.poster_path ? (
                      <img
                        src={getTmdbPosterUrl(movie.poster_path, "w300")}
                        alt={getTmdbTitle(movie)}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full bg-white/5" />
                    )}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-white group-hover:text-[#ff5a5a] transition">
                      {getTmdbTitle(movie)}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {movie.media_type === "movie" ? "Phim lẻ" : "Series"}{" "}
                      {(movie.release_date || movie.first_air_date || "").slice(0, 4) && (
                        <>• {(movie.release_date || movie.first_air_date || "").slice(0, 4)}</>
                      )}
                    </p>
                  </div>

                  {/* Score */}
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-yellow-400">★ {movie.vote_average.toFixed(1)}</p>
                    <p className="text-[10px] text-slate-500">{movie.vote_count.toLocaleString()} lượt</p>
                  </div>

                  {/* Expand icon */}
                  <span className="shrink-0 text-slate-400 transition group-hover:text-white">
                    {isExpanded ? "▲" : "▼"}
                  </span>
                </button>

                {/* Expanded details */}
                {isExpanded && (
                  <div className="border-t border-white/10 bg-white/[0.02] p-4">
                    <div className="flex flex-col gap-4 sm:flex-row">
                      {/* Large poster */}
                      {movie.poster_path && (
                        <div className="w-32 shrink-0 overflow-hidden rounded-lg">
                          <img
                            src={getTmdbPosterUrl(movie.poster_path, "w500")}
                            alt={getTmdbTitle(movie)}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}

                      {/* Details */}
                      <div className="flex-1 space-y-3">
                        <div>
                          <h3 className="text-lg font-bold text-white">{getTmdbTitle(movie)}</h3>
                          {movie.original_title && movie.original_title !== getTmdbTitle(movie) && (
                            <p className="mt-1 text-sm text-slate-400">{movie.original_title}</p>
                          )}
                          {movie.original_name && movie.original_name !== getTmdbTitle(movie) && (
                            <p className="mt-1 text-sm text-slate-400">{movie.original_name}</p>
                          )}
                        </div>

                        {movie.overview && (
                          <p className="text-sm leading-relaxed text-slate-300">{movie.overview}</p>
                        )}

                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span className="rounded-full bg-yellow-500/20 px-2.5 py-1 font-semibold text-yellow-400">
                            ★ {movie.vote_average.toFixed(1)} / 10
                          </span>
                          <span className="text-slate-400">
                            {movie.vote_count.toLocaleString()} đánh giá
                          </span>
                          <span className="text-slate-400">
                            Độ phổ biến: {movie.popularity.toFixed(0)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSearch(movie);
                          }}
                          className="cp-btn cp-btn-primary text-sm"
                        >
                          🔍 Tìm trong ứng dụng
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
