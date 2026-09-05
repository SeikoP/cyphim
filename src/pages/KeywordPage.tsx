import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { MovieCard } from "../components/MovieCard";
import { navigateBackWithFallback, useAndroidBackHandler } from "../lib/android-navigation";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { searchMovies } from "../services/phimapi/search";
import type { Movie } from "../types/movie";
import { SearchPage } from "./SearchPage";

export function KeywordPage() {
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  if (isAndroidCompact) {
    return <AndroidKeywordDiscoveryPage />;
  }

  return <DesktopKeywordPage />;
}

function AndroidKeywordDiscoveryPage() {
  const { keyword = "" } = useParams();
  const decodedKeyword = decodeURIComponent(keyword);
  return (
    <SearchPage
      androidDiscoveryPreset={{
        title: decodedKeyword || "Từ khóa",
        summary: "Từ khóa này đang mở cùng chung shell khám phá Android, nên bạn có thể tiếp tục tìm theo tên hoặc đổi nhánh duyệt ngay tại đây.",
        keyword: decodedKeyword,
        sourceKind: "keyword",
      }}
    />
  );
}

function DesktopKeywordPage() {
  const { keyword = "" } = useParams();
  const decodedKeyword = decodeURIComponent(keyword);
  const navigate = useNavigate();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useAndroidBackHandler(Boolean(isAndroidCompact), () =>
    navigateBackWithFallback(navigate, `/tim-kiem?keyword=${encodeURIComponent(decodedKeyword)}`)
  );

  useEffect(() => {
    if (!decodedKeyword) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");
      try {
        const results = await searchMovies(decodedKeyword);
        if (!cancelled) {
          setMovies(results);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không thể tải phim theo từ khóa.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [decodedKeyword]);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-panel cp-reveal mb-5 p-4 sm:p-5">
        <p className="cp-eyebrow">Từ khóa</p>
        <h1 className="cp-title-page mt-1">{decodedKeyword || "Không rõ từ khóa"}</h1>
        <p className="cp-subtitle mt-2">
          Khám phá nhanh các phim liên quan theo từ khóa nội dung, tên phim hoặc metadata liên đới.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="cp-chip">{movies.length} kết quả</span>
          <Link to={`/tim-kiem?keyword=${encodeURIComponent(decodedKeyword)}`} className="cp-btn cp-btn-ghost text-xs">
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
          Không có phim nào khớp với từ khóa này.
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
