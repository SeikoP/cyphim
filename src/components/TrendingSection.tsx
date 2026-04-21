import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getTmdbTrending, getTmdbPosterUrl, getTmdbTitle, TMDB_REGIONS, type TmdbMovie } from "../services/api";
import { SectionTitle } from "./SectionTitle";

const CACHE_PREFIX = "tmdb_trending_section_v2_";
const CACHE_TTL = 30 * 60 * 1000;

function loadCache(region: string): TmdbMovie[] | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + region);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt: number; items: TmdbMovie[] };
    if (Date.now() - parsed.updatedAt > CACHE_TTL) return null;
    return parsed.items;
  } catch { return null; }
}

function saveCache(region: string, items: TmdbMovie[]) {
  try {
    localStorage.setItem(CACHE_PREFIX + region, JSON.stringify({ updatedAt: Date.now(), items }));
  } catch { /* bỏ qua */ }
}

// Chỉ hiển thị một số quốc gia phổ biến trong section nhỏ
const QUICK_REGIONS = TMDB_REGIONS.slice(0, 6);

export function TrendingSection() {
  const [region, setRegion] = useState("");
  const [movies, setMovies] = useState<TmdbMovie[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    async function load() {
      const cached = loadCache(region);
      if (cached) {
        if (!cancelled) { setMovies(cached); setIsLoading(false); }
        return;
      }

      try {
        const items = await getTmdbTrending("all", "week", region);
        if (!cancelled) {
          const slice = items.slice(0, 20);
          setMovies(slice);
          saveCache(region, slice);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được danh sách trending");
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [region]);

  function handleClick(movie: TmdbMovie) {
    navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`);
  }

  if (error) return null;

  return (
    <section aria-label="Phim trending tuần này" className="mb-8">
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionTitle title="🔥 Trending tuần này" />
        <button
          type="button"
          onClick={() => navigate("/xep-hang")}
          className="cp-btn cp-btn-ghost text-xs"
        >
          Xem tất cả
        </button>
      </div>

      {/* Region chips */}
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo quốc gia">
        {QUICK_REGIONS.map((r) => (
          <button
            key={r.code}
            type="button"
            onClick={() => setRegion(r.code)}
            className={`rounded-full px-3 py-0.5 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e50914] ${
              region === r.code
                ? "bg-[#e50914] text-white"
                : "border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
            aria-pressed={region === r.code}
          >
            {r.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex gap-3 overflow-hidden">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="min-w-[130px] max-w-[130px] animate-shimmer rounded-xl bg-[#ffffff0f]"
              style={{ aspectRatio: "2/3" }}
            />
          ))}
        </div>
      ) : (
        <div
          ref={rowRef}
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2"
          style={{ scrollbarWidth: "none" }}
        >
          {movies.map((movie, index) => (
            <button
              key={movie.id}
              type="button"
              onClick={() => handleClick(movie)}
              className="group relative min-w-[130px] max-w-[130px] snap-start overflow-hidden rounded-xl border border-white/10 bg-[#151b29] shadow-panel transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e50914]"
              aria-label={`Tìm kiếm ${getTmdbTitle(movie)}`}
              title={`Tìm kiếm "${getTmdbTitle(movie)}" trong ứng dụng`}
            >
              {/* Rank badge */}
              <span className="absolute left-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-[#e50914] text-[11px] font-extrabold text-white shadow">
                {index + 1}
              </span>

              {/* Media type badge */}
              <span className="absolute right-1.5 top-1.5 z-10 rounded-full bg-black/70 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white">
                {movie.media_type === "movie" ? "Phim" : "Series"}
              </span>

              {/* Poster */}
              <div className="aspect-[2/3] overflow-hidden bg-[#0c1321]">
                {movie.poster_path ? (
                  <img
                    src={getTmdbPosterUrl(movie.poster_path, "w300")}
                    alt={getTmdbTitle(movie)}
                    loading="lazy"
                    className="h-full w-full object-cover transition group-hover:scale-105"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-600 text-xs px-2 text-center">
                    {getTmdbTitle(movie)}
                  </div>
                )}
              </div>

              {/* Title */}
              <div className="p-1.5">
                <p className="line-clamp-2 text-left text-[11px] font-medium leading-tight text-slate-200">
                  {getTmdbTitle(movie)}
                </p>
                <p className="mt-0.5 text-left text-[10px] text-yellow-400">
                  ★ {movie.vote_average.toFixed(1)}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
