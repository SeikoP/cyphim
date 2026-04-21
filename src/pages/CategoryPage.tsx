import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getCategoryMovies } from "../services/api";
import type { Movie } from "../types/movie";
import { MovieCard } from "../components/MovieCard";
import { LoadingSkeleton } from "../components/LoadingSkeleton";

interface CategoryPageProps {
  type: "the-loai" | "quoc-gia";
}

export function CategoryPage({ type }: CategoryPageProps) {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const [slugInput, setSlugInput] = useState(slug);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setSlugInput(slug);
    setPage(1);
  }, [slug]);

  useEffect(() => {
    if (!slug) return;

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const payload = await getCategoryMovies(type, slug, page);
        if (!cancelled) {
          setMovies(payload.items ?? []);
          setTotalPages(payload.pagination?.totalPages ?? page);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không thể tải danh sách");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [slug, type, page]);

  const applySlug = () => {
    const nextSlug = slugInput.trim().toLowerCase();
    if (!nextSlug) return;
    navigate(`/${type}/${encodeURIComponent(nextSlug)}`);
  };

  const formatSlug = (value: string) => {
    return value
      .split("-")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  };

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8">
      <div className="cp-panel mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <h1 className="text-2xl font-bold text-white">
          {type === "the-loai" ? "Thể loại" : "Quốc gia"}: {formatSlug(slug)}
        </h1>

        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
          <input
            value={slugInput}
            onChange={(event) => setSlugInput(event.target.value)}
            placeholder={type === "the-loai" ? "vd: hanh-dong" : "vd: han-quoc"}
            className="cp-input w-44 px-2 py-2 text-xs"
          />
          <button
            type="button"
            onClick={applySlug}
            className="cp-btn cp-btn-primary text-xs"
          >
            Đổi bộ lọc
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            aria-label="Trang trước"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="cp-btn cp-btn-ghost"
          >
            Trước
          </button>
          <span className="text-sm text-slate-300" aria-live="polite">Trang {page}/{totalPages}</span>
          <button
            type="button"
            disabled={page >= totalPages}
            aria-label="Trang sau"
            onClick={() => setPage((p) => p + 1)}
            className="cp-btn cp-btn-ghost"
          >
            Sau
          </button>
        </div>
      </div>

      {loading && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <LoadingSkeleton rows={4} />
          <LoadingSkeleton rows={4} />
          <LoadingSkeleton rows={4} className="hidden lg:block" />
        </div>
      )}
      {error && <p className="cp-error mb-4">{error}</p>}

      <div className="cp-grid-movies">
        {movies.map((movie) => (
          <MovieCard key={`${movie.slug}-${movie._id ?? ""}`} movie={movie} />
        ))}
      </div>
    </section>
  );
}
