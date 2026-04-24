import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { MovieCard } from "../components/MovieCard";
import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import {
  decodeUnicode,
  getCatalogMovies,
  getTaxonomyOptions,
  type OPhimBrowseFilters,
  type OPhimListType,
  type OPhimSortField,
  type OPhimSortType,
  type TaxonomyOption,
} from "../services/api";
import type { Movie } from "../types/movie";

const BROWSE_CACHE_PREFIX = "ophim_browse_v1_";
const BROWSE_CACHE_TTL = 20 * 60 * 1000;

const LIST_TYPE_LABELS: Record<OPhimListType, string> = {
  "phim-moi-cap-nhat": "Mới cập nhật",
  "phim-bo": "Phim bộ",
  "phim-le": "Phim lẻ",
  "hoat-hinh": "Hoạt hình",
  "tv-shows": "TV Shows",
  "subteam": "Subteam",
};

const LIST_TYPE_OPTIONS = Object.entries(LIST_TYPE_LABELS) as Array<[OPhimListType, string]>;

function isValidListType(value: string): value is OPhimListType {
  return value in LIST_TYPE_LABELS;
}

function getBrowseCacheKey(listType: OPhimListType, page: number, filters: OPhimBrowseFilters): string {
  return `${BROWSE_CACHE_PREFIX}${listType}_${page}_${filters.sortField || "modified.time"}_${filters.sortType || "desc"}_${filters.year || "all"}_${filters.country || "all"}_${filters.category || "all"}`;
}

export function CatalogPage() {
  const { slug = "phim-moi-cap-nhat" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [categoryOptions, setCategoryOptions] = useState<TaxonomyOption[]>([]);
  const [countryOptions, setCountryOptions] = useState<TaxonomyOption[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  const listType: OPhimListType = isValidListType(slug) ? slug : "phim-moi-cap-nhat";
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const sortField = (searchParams.get("sort_field") as OPhimSortField | null) || "modified.time";
  const sortType = (searchParams.get("sort_type") as OPhimSortType | null) || "desc";
  const year = searchParams.get("year") || "";
  const category = searchParams.get("category") || "";
  const country = searchParams.get("country") || "";

  const appliedFilters = useMemo<OPhimBrowseFilters>(
    () => ({
      sortField,
      sortType,
      year,
      category,
      country,
    }),
    [category, country, sortField, sortType, year]
  );

  useEffect(() => {
    let cancelled = false;

    async function loadTaxonomy() {
      try {
        const { categories, countries } = await getTaxonomyOptions();
        if (cancelled) return;
        setCategoryOptions(categories);
        setCountryOptions(countries);
      } catch {
        if (!cancelled) {
          setCategoryOptions([]);
          setCountryOptions([]);
        }
      }
    }

    loadTaxonomy();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadCatalog() {
      setLoading(true);
      setError("");

      try {
        const cacheKey = getBrowseCacheKey(listType, page, appliedFilters);
        const cached = readRuntimeCache<{ items: Movie[]; totalPages: number } | null>(cacheKey, BROWSE_CACHE_TTL);
        if (cached) {
          if (!cancelled) {
            setMovies(cached.items);
            setTotalPages(cached.totalPages);
            setLoading(false);
          }
          return;
        }

        const payload = await getCatalogMovies(listType, page, appliedFilters);
        if (cancelled) return;
        const items = payload.items ?? [];
        const resolvedTotalPages = payload.pagination?.totalPages ?? page;
        setMovies(items);
        setTotalPages(resolvedTotalPages);
        writeRuntimeCache(cacheKey, {
          items,
          totalPages: resolvedTotalPages,
        });
      } catch (err) {
        if (!cancelled) {
          setMovies([]);
          setError(err instanceof Error ? err.message : "Không thể tải danh sách phim.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [appliedFilters, listType, page]);

  const setFilterParams = (patch: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if (value) {
        next.set(key, value);
      } else {
        next.delete(key);
      }
    });
    if (!patch.page) {
      next.set("page", "1");
    }
    setSearchParams(next, { replace: true });
  };

  const clearFilters = () => {
    const next = new URLSearchParams();
    next.set("page", "1");
    next.set("sort_field", "modified.time");
    next.set("sort_type", "desc");
    setSearchParams(next, { replace: true });
  };

  const activeFilterCount = [year, category, country].filter(Boolean).length;

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-detail-section cp-reveal mb-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="cp-eyebrow">Duyệt kho phim OPhim</p>
            <h1 className="cp-title-page mt-1">{LIST_TYPE_LABELS[listType]}</h1>
            <p className="cp-subtitle mt-2">
              Dữ liệu lấy trực tiếp từ OPhim API với bộ lọc theo năm, thể loại, quốc gia và sắp xếp.
            </p>
          </div>
          <Link to="/tim-kiem" className="cp-btn cp-btn-ghost text-sm">
            Mở tìm kiếm nâng cao
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {LIST_TYPE_OPTIONS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => navigate(`/danh-sach/${value}`)}
              className={`cp-btn text-xs ${listType === value ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {(activeFilterCount > 0 || page > 1) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {page > 1 && <span className="cp-chip">Trang {page}</span>}
            {year && <span className="cp-chip">Năm {year}</span>}
            {category && <span className="cp-chip">Thể loại đã chọn</span>}
            {country && <span className="cp-chip">Quốc gia đã chọn</span>}
          </div>
        )}
      </div>

      <div className={`grid gap-5 ${isAndroidCompact ? "lg:grid-cols-1" : "lg:grid-cols-[260px_1fr] lg:items-start"}`}>
        <aside className={`cp-studio-sidebar cp-reveal p-4 ${isAndroidCompact ? "" : "lg:sticky lg:top-24"}`} style={{ animationDelay: "40ms" }}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="cp-title-section text-base">Bộ lọc</h2>
            {activeFilterCount > 0 && (
              <button type="button" onClick={clearFilters} className="cp-btn cp-btn-ghost text-xs">
                Xóa lọc
              </button>
            )}
          </div>

          <div className="space-y-3">
            <select
              value={`${sortField}:${sortType}`}
              onChange={(event) => {
                const [nextField, nextType] = event.target.value.split(":");
                setFilterParams({
                  sort_field: nextField,
                  sort_type: nextType,
                });
              }}
              className="cp-select"
              aria-label="Sắp xếp danh sách"
            >
              <option value="modified.time:desc">Mới cập nhật</option>
              <option value="_id:desc">Mới thêm</option>
              <option value="year:desc">Năm mới nhất</option>
              <option value="year:asc">Năm cũ nhất</option>
            </select>

            <select
              value={year}
              onChange={(event) => setFilterParams({ year: event.target.value })}
              className="cp-select"
              aria-label="Lọc theo năm phát hành"
            >
              <option value="">Tất cả năm</option>
              {Array.from({ length: new Date().getFullYear() - 1999 }, (_, index) => new Date().getFullYear() - index).map((yearOption) => (
                <option key={yearOption} value={String(yearOption)}>
                  {yearOption}
                </option>
              ))}
            </select>

            <select
              value={category}
              onChange={(event) => setFilterParams({ category: event.target.value })}
              className="cp-select"
              aria-label="Lọc theo thể loại"
            >
              <option value="">Tất cả thể loại</option>
              {categoryOptions.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>

            <select
              value={country}
              onChange={(event) => setFilterParams({ country: event.target.value })}
              className="cp-select"
              aria-label="Lọc theo quốc gia"
            >
              <option value="">Tất cả quốc gia</option>
              {countryOptions.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        </aside>

        <div>
          <div className="cp-detail-section cp-reveal mb-4 flex flex-wrap items-center justify-between gap-3 p-4" style={{ animationDelay: "60ms" }}>
            <p className="text-sm text-slate-300">
              Trang <span className="font-semibold text-white">{page}</span> / {totalPages}
              {movies.length > 0 && (
                <span className="text-slate-500"> · {movies.length} phim</span>
              )}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setFilterParams({ page: String(Math.max(1, page - 1)) })}
                className="cp-btn cp-btn-ghost text-sm"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setFilterParams({ page: String(page + 1) })}
                className="cp-btn cp-btn-ghost text-sm"
              >
                Sau
              </button>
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
            <div className="cp-detail-section p-5 text-sm text-slate-300">
              Không có phim nào khớp với bộ lọc hiện tại.
            </div>
          )}

          {!loading && movies.length > 0 && (
            <div className={isAndroidCompact ? "grid grid-cols-2 gap-3 sm:grid-cols-3" : "cp-grid-movies"}>
              {movies.map((movie) => (
                <MovieCard key={`${movie.slug}-${movie._id ?? ""}`} movie={movie} compact={isAndroidCompact} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
