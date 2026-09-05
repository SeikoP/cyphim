import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CatalogPage } from "./CatalogPage";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { MovieCard } from "../components/MovieCard";
import { navigateBackWithFallback, useAndroidBackHandler } from "../lib/android-navigation";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { getCategoryMovies } from "../services/phimapi/catalog";
import type { Movie } from "../types/movie";

interface CategoryPageProps {
  type: "the-loai" | "quoc-gia";
}

function formatCategorySlug(value: string) {
  return value
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function CategoryPage({ type }: CategoryPageProps) {
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  if (isAndroidCompact) {
    return <AndroidCategoryDiscoveryPage type={type} />;
  }

  return <DesktopCategoryPage type={type} />;
}

function AndroidCategoryDiscoveryPage({ type }: CategoryPageProps) {
  const { slug = "" } = useParams();
  const label = formatCategorySlug(slug) || (type === "the-loai" ? "Thể loại" : "Quốc gia");
  return (
    <CatalogPage
      androidDiscoveryPreset={{
        title: label,
        summary: type === "the-loai"
          ? "Nhánh khám phá này đang khóa theo thể loại, bạn vẫn có thể tìm theo tên hoặc siết thêm bộ lọc còn lại."
          : "Nhánh khám phá này đang khóa theo quốc gia, bạn vẫn có thể tìm theo tên hoặc siết thêm bộ lọc còn lại.",
        sourceKind: type === "the-loai" ? "category" : "country",
        forcedFilters: type === "the-loai" ? { category: slug } : { country: slug },
        browseRootHref: type === "the-loai" ? `/the-loai/${slug}` : `/quoc-gia/${slug}`,
      }}
    />
  );
}

function DesktopCategoryPage({ type }: CategoryPageProps) {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const [slugInput, setSlugInput] = useState(slug);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [allMovies, setAllMovies] = useState<Movie[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [filterYearFrom, setFilterYearFrom] = useState("");
  const [filterYearTo, setFilterYearTo] = useState("");

  useAndroidBackHandler(Boolean(isAndroidCompact), () =>
    navigateBackWithFallback(navigate, `/danh-sach/phim-moi-cap-nhat`)
  );

  useEffect(() => {
    setSlugInput(slug);
    setPage(1);
    setFilterYear("");
    setFilterYearFrom("");
    setFilterYearTo("");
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
          const items = payload.items ?? [];
          setAllMovies(items);
          setMovies(items);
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

  useEffect(() => {
    let filtered = allMovies;

    if (filterYear) {
      filtered = filtered.filter((m) => String(m.year) === filterYear);
    } else if (filterYearFrom || filterYearTo) {
      const from = filterYearFrom ? parseInt(filterYearFrom) : 0;
      const to = filterYearTo ? parseInt(filterYearTo) : 9999;
      filtered = filtered.filter((m) => {
        const year = m.year ?? 0;
        return year >= from && year <= to;
      });
    }

    setMovies(filtered);
  }, [allMovies, filterYear, filterYearFrom, filterYearTo]);

  const applySlug = () => {
    const nextSlug = slugInput.trim().toLowerCase();
    if (!nextSlug) return;
    navigate(`/${type}/${encodeURIComponent(nextSlug)}`);
  };

  const availableYears = Array.from(
    new Set(allMovies.map((m) => m.year).filter((year): year is number => typeof year === "number"))
  ).sort((a, b) => b - a);

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8">
      <div className="cp-panel cp-reveal mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <h1 className="text-2xl font-bold text-white">
          {type === "the-loai" ? "Thể loại" : "Quốc gia"}: {formatCategorySlug(slug)}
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

      {availableYears.length > 1 && (
        <div className="cp-panel cp-reveal mb-4 flex flex-wrap items-center gap-2 p-3" style={{ animationDelay: "45ms" }}>
          <select
            value={filterYear}
            onChange={(e) => {
              setFilterYear(e.target.value);
              if (e.target.value) {
                setFilterYearFrom("");
                setFilterYearTo("");
              }
            }}
            className="cp-input max-w-[130px] text-sm"
            aria-label="Lọc theo năm"
          >
            <option value="">Tất cả năm</option>
            {availableYears.map((y) => <option key={y} value={String(y)}>{y}</option>)}
          </select>

          {!filterYear && (
            <div className="flex items-center gap-1">
              <input
                type="number"
                placeholder="Từ năm"
                value={filterYearFrom}
                onChange={(e) => setFilterYearFrom(e.target.value)}
                className="cp-input w-[90px] text-sm"
                aria-label="Từ năm"
                min="1900"
                max="2100"
              />
              <span className="text-slate-400 text-xs">-</span>
              <input
                type="number"
                placeholder="Đến năm"
                value={filterYearTo}
                onChange={(e) => setFilterYearTo(e.target.value)}
                className="cp-input w-[90px] text-sm"
                aria-label="Đến năm"
                min="1900"
                max="2100"
              />
            </div>
          )}

          {(filterYear || filterYearFrom || filterYearTo) && (
            <button
              type="button"
              onClick={() => {
                setFilterYear("");
                setFilterYearFrom("");
                setFilterYearTo("");
              }}
              className="cp-btn cp-btn-ghost text-xs"
            >
              Xóa bộ lọc
            </button>
          )}

          {allMovies.length > 0 && (
            <span className="text-xs text-slate-400 ml-auto">
              Hiển thị {movies.length}/{allMovies.length} phim
            </span>
          )}
        </div>
      )}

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
