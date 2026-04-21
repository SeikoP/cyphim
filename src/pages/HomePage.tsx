import { useEffect, useState } from "react";
import { ContinueCard } from "../components/ContinueCard";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { MovieCard } from "../components/MovieCard";
import { SectionTitle } from "../components/SectionTitle";
import { TrendingSection } from "../components/TrendingSection";
import { getNewMovies } from "../services/api";
import { getContinueWatching, getFavorites, onLibraryUpdated, type ContinueWatchingItem } from "../services/library";
import type { Movie } from "../types/movie";

interface ContinueGroup {
  item: ContinueWatchingItem;
  extraEpisodes: number;
}

export function HomePage() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [favorites, setFavorites] = useState<Movie[]>([]);
  const [continueWatching, setContinueWatching] = useState<ContinueGroup[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadLibrary = () => {
    setFavorites(getFavorites().slice(0, 10));

    const grouped = new Map<string, ContinueWatchingItem[]>();
    for (const entry of getContinueWatching()) {
      const current = grouped.get(entry.movieSlug) || [];
      current.push(entry);
      grouped.set(entry.movieSlug, current);
    }

    const groupedCards = Array.from(grouped.values())
      .map((entries) => {
        const sorted = [...entries].sort((a, b) => b.updatedAt - a.updatedAt);
        return {
          item: sorted[0],
          extraEpisodes: Math.max(0, sorted.length - 1)
        };
      })
      .sort((a, b) => b.item.updatedAt - a.item.updatedAt)
      .slice(0, 12);

    setContinueWatching(groupedCards);
  };

  const loadPage = async (nextPage: number, append: boolean) => {
    setLoading(true);
    setError("");
    try {
      const payload = await getNewMovies(nextPage);
      const newItems = payload.items ?? [];
      setMovies((prev: Movie[]) => (append ? [...prev, ...newItems] : newItems));
      setPage(payload.pagination?.currentPage ?? nextPage);
      setTotalPages(payload.pagination?.totalPages ?? nextPage);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách phim");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPage(1, false);
    loadLibrary();
    return onLibraryUpdated(loadLibrary);
  }, []);

  return (
    <section className="mx-auto w-full max-w-6xl space-y-10 px-4 py-6 sm:px-8">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-r from-[#171b27] via-[#111722] to-[#0e131f] p-5 shadow-panel animate-fade-up sm:p-7">
        <div className="absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[#e50914]/25 blur-2xl" />
        <div className="absolute -left-8 bottom-0 h-36 w-36 rounded-full bg-[#f59e0b]/15 blur-2xl" />
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#ff6a6a]">CyPhim Premium</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-extrabold leading-tight text-white sm:text-5xl">Không gian điện ảnh sống động trong từng tập phim</h1>
        <p className="mt-4 max-w-2xl text-sm text-slate-300 sm:text-base">Tất cả thao tác bằng tiếng Việt, đồng bộ tiến trình xem, lưu yêu thích và quay lại đúng khoảnh khắc bạn đang dở.</p>
      </div>

      {continueWatching.length > 0 && (
        <div>
          <SectionTitle title="Tiếp tục xem" subtitle="Mở lại nhanh những tập bạn đang xem dở" />
          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2">
            {continueWatching.map((item) => (
              <ContinueCard key={`${item.item.movieSlug}-${item.item.episodeName}`} item={item.item} extraEpisodes={item.extraEpisodes} />
            ))}
          </div>
        </div>
      )}

      <TrendingSection />

      {favorites.length > 0 && (
        <div>
          <SectionTitle title="Danh sách yêu thích" subtitle="Những phim bạn đã đánh dấu để xem sau" />
          <div className="cp-grid-movies">
            {favorites.map((movie: Movie) => (
              <MovieCard key={`fav-${movie.slug}-${movie._id ?? ""}`} movie={movie} />
            ))}
          </div>
        </div>
      )}

      <div>
        <SectionTitle title="Phim mới cập nhật" subtitle="Danh sách phim mới nhất từ Nguồn C" />

        {error && <p className="cp-error mb-4">{error}</p>}

        {loading && movies.length === 0 && (
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <LoadingSkeleton rows={4} />
            <LoadingSkeleton rows={4} />
            <LoadingSkeleton rows={4} className="hidden lg:block" />
          </div>
        )}

        <div className="cp-grid-movies">
          {movies.map((movie: Movie) => (
            <MovieCard key={`${movie.slug}-${movie._id ?? ""}`} movie={movie} />
          ))}
        </div>

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={loading || page >= totalPages}
            aria-label={loading ? "Đang tải thêm phim" : page >= totalPages ? "Đã hết dữ liệu" : "Xem thêm phim"}
            onClick={() => loadPage(page + 1, true)}
            className="cp-btn cp-btn-primary px-5"
          >
            {loading ? "Đang tải..." : page >= totalPages ? "Đã hết dữ liệu" : "Xem thêm"}
          </button>
        </div>
      </div>
    </section>
  );
}
