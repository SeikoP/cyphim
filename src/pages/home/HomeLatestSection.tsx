import { Link } from "react-router-dom";
import { MovieCard } from "../../components/MovieCard";
import { useHomeLatestMovies } from "./useHomeLatestMovies";

interface HomeLatestSectionProps { limit: number; }

export function HomeLatestSection({ limit }: HomeLatestSectionProps) {
  const { movies, loading, error } = useHomeLatestMovies(limit);

  return (
    <section className="cp-reveal" aria-label="Phim mới cập nhật">
      <div className="cp-section-header">
        <h2 className="cp-title-section">Phim mới cập nhật</h2>
        <Link to="/danh-sach/phim-moi-cap-nhat" className="cp-section-link">Xem tất cả →</Link>
      </div>
      {loading ? <div className="cp-detail-section p-4 text-sm text-slate-400">Đang tải phim mới...</div> : error ? <div className="cp-detail-section p-4 text-sm text-rose-300">Không thể tải phim mới cập nhật.</div> : movies.length === 0 ? <div className="cp-detail-section p-4 text-sm text-slate-400">Chưa có phim mới cập nhật.</div> : <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{movies.map((movie) => <MovieCard key={movie.slug} movie={movie} compact glow />)}</div>}
    </section>
  );
}
