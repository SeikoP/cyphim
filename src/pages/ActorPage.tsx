import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { MovieCard } from "../components/MovieCard";
import { normalizeText } from "../services/fuzzySearch";
import { decodeUnicode } from "../services/text";
import { searchMovies } from "../services/phimapi/search";
import type { Movie } from "../types/movie";

function collectPeople(movie: Movie): string[] {
  const actorValues = Array.isArray(movie.actor) ? movie.actor : [];
  const castValues = Array.isArray(movie.casts)
    ? movie.casts
    : movie.casts
      ? [movie.casts]
      : [];

  return Array.from(
    new Set([...actorValues, ...castValues].map((item) => decodeUnicode(item || "").trim()).filter(Boolean))
  );
}

export function ActorPage() {
  const { name = "" } = useParams();
  const actorName = decodeURIComponent(name);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!actorName) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const results = await searchMovies(actorName, { mode: "actor" });
        if (cancelled) return;
        const expectedName = normalizeText(actorName);
        const filtered = results.filter((movie) =>
          collectPeople(movie).some((person) => normalizeText(person) === expectedName)
        );
        setMovies(filtered.length > 0 ? filtered : results);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không thể tải danh sách phim theo diễn viên.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [actorName]);

  const actorCountLabel = useMemo(() => `${movies.length} phim liên quan`, [movies.length]);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-panel cp-reveal mb-5 p-4 sm:p-5">
        <p className="cp-eyebrow">Diễn viên</p>
        <h1 className="cp-title-page mt-1">{actorName || "Không rõ tên"}</h1>
        <p className="cp-subtitle mt-2">
          Kết quả được gom từ metadata diễn viên/cast của PhimAPI và fallback theo tìm kiếm tên.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="cp-chip">{actorCountLabel}</span>
          <Link to={`/tim-kiem?actor=${encodeURIComponent(actorName)}&keyword=${encodeURIComponent(actorName)}`} className="cp-btn cp-btn-ghost text-xs">
            Mở ở tìm kiếm nâng cao
          </Link>
        </div>
      </div>

      {loading && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <LoadingSkeleton key={index} rows={4} />
          ))}
        </div>
      )}

      {error && <p className="cp-error mb-4">{error}</p>}

      {!loading && !error && movies.length === 0 && (
        <div className="cp-panel p-4 text-sm text-slate-300">
          Chưa tìm thấy phim nào gắn với diễn viên này trong dữ liệu hiện có.
        </div>
      )}

      {!loading && movies.length > 0 && (
        <div className="cp-grid-movies">
          {movies.map((movie) => (
            <MovieCard key={`${movie.slug}-${movie._id ?? ""}`} movie={movie} />
          ))}
        </div>
      )}
    </section>
  );
}
