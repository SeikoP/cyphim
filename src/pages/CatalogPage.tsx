import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import type { MobileFilterSheetState } from "../lib/app-chrome";
import { MovieCard } from "../components/MovieCard";
import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import {
  decodeUnicode,
  getCatalogMovies,
  getPosterUrl,
  getTaxonomyOptions,
  type OPhimBrowseFilters,
  type OPhimListType,
  type OPhimSortField,
  type OPhimSortType,
  type TaxonomyOption,
} from "../services/api";
import { formatEpisodeLabel } from "../services/text";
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
const FEATURED_CATEGORY_SLUGS = ["hanh-dong", "tinh-cam", "co-trang", "kinh-di", "hoat-hinh", "vien-tuong", "bi-an", "phieu-luu"];
const FEATURED_COUNTRY_SLUGS = ["trung-quoc", "han-quoc", "nhat-ban", "au-my", "thai-lan", "viet-nam"];

function isValidListType(value: string): value is OPhimListType {
  return value in LIST_TYPE_LABELS;
}

function getBrowseCacheKey(listType: OPhimListType, page: number, filters: OPhimBrowseFilters): string {
  return `${BROWSE_CACHE_PREFIX}${listType}_${page}_${filters.sortField || "modified.time"}_${filters.sortType || "desc"}_${filters.year || "all"}_${filters.country || "all"}_${filters.category || "all"}`;
}

function getMovieDisplayYear(movie: Movie): string {
  const candidates = [movie.year, movie.time, movie.name, movie.origin_name, movie.original_name];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const year = String(candidate).match(/\b(19|20)\d{2}\b/)?.[0];
    if (year) return year;
  }
  return "";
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
  const [mobileSheetState, setMobileSheetState] = useState<MobileFilterSheetState>("closed");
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

  useEffect(() => {
    if (!isAndroidCompact || mobileSheetState === "closed") return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isAndroidCompact, mobileSheetState]);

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
  const spotlightMovie = movies[0] ?? null;
  const spotlightTitle = spotlightMovie ? decodeUnicode(spotlightMovie.name || spotlightMovie.origin_name || spotlightMovie.slug) : "";
  const spotlightOrigin = spotlightMovie ? decodeUnicode(spotlightMovie.origin_name || spotlightMovie.original_name || "") : "";
  const spotlightEpisode = spotlightMovie ? formatEpisodeLabel(spotlightMovie.current_episode || spotlightMovie.episode_current || "") : "";
  const featuredCategories = categoryOptions.filter((item) => FEATURED_CATEGORY_SLUGS.includes(item.slug)).slice(0, 8);
  const featuredCountries = countryOptions.filter((item) => FEATURED_COUNTRY_SLUGS.includes(item.slug)).slice(0, 6);
  const appliedBadges = [
    page > 1 ? `Trang ${page}` : "",
    year ? `Năm ${year}` : "",
    category ? `Thể loại đang lọc` : "",
    country ? `Quốc gia đang lọc` : "",
  ].filter(Boolean) as string[];
  const currentYear = new Date().getFullYear();
  const quickBrowseCards = [
    {
      id: "fresh",
      eyebrow: "Đi thẳng",
      title: "Mới cập nhật hôm nay",
      description: "Quét các phim vừa đổi tập hoặc vừa lên mới, không cần chỉnh nhiều bộ lọc.",
      actionLabel: "Xem luồng mới",
      active: listType === "phim-moi-cap-nhat" && !year && !country && !category,
      onClick: () => {
        navigate("/danh-sach/phim-moi-cap-nhat");
        setSearchParams(new URLSearchParams({ page: "1", sort_field: "modified.time", sort_type: "desc" }), { replace: true });
      },
    },
    {
      id: "asia-series",
      eyebrow: "Theo gu",
      title: "Phim bộ châu Á",
      description: "Vào thẳng luồng phim bộ đang lên tập mới từ Trung Quốc, Hàn Quốc, Nhật Bản và Thái Lan.",
      actionLabel: "Mở phim bộ",
      active: listType === "phim-bo" && !category && ["trung-quoc", "han-quoc", "nhat-ban", "thai-lan"].includes(country),
      onClick: () => {
        navigate("/danh-sach/phim-bo");
        setSearchParams(new URLSearchParams({ page: "1", sort_field: "modified.time", sort_type: "desc", country: "trung-quoc" }), { replace: true });
      },
    },
    {
      id: "movie-night",
      eyebrow: "Xem nhanh",
      title: "Phim lẻ tối nay",
      description: "Chuyển sang danh sách phim lẻ để tìm thứ có thể xem trọn trong một lần.",
      actionLabel: "Duyệt phim lẻ",
      active: listType === "phim-le",
      onClick: () => {
        navigate("/danh-sach/phim-le");
        setSearchParams(new URLSearchParams({ page: "1", sort_field: "modified.time", sort_type: "desc" }), { replace: true });
      },
    },
    {
      id: "new-year",
      eyebrow: "Theo năm",
      title: `Phim ${currentYear}`,
      description: "Lọc nhanh về năm phát hành mới nhất để tránh mất thời gian cuộn quá sâu.",
      actionLabel: `Xem phim ${currentYear}`,
      active: year === String(currentYear),
      onClick: () => setFilterParams({ year: String(currentYear) }),
    },
  ];
  const activeFilterLabels = [
    categoryOptions.find((item) => item.slug === category)?.name,
    countryOptions.find((item) => item.slug === country)?.name,
    year ? `Năm ${year}` : "",
  ].filter(Boolean) as string[];
  const catalogSummary = isAndroidCompact
    ? "Vào thẳng các lối duyệt nhanh theo gu rồi tinh tiếp bằng chip thể loại, quốc gia và năm."
    : "Đây là khu duyệt phim theo nhịp thư viện: đổi danh mục, quét theo thể loại, quốc gia, năm phát hành và nhịp cập nhật thay vì chỉ gõ tên phim.";
  const quickBrowseSummary = isAndroidCompact
    ? "Chọn một nhánh gần với ý định xem rồi cuộn tiếp trong cùng màn."
    : "Thay vì tự phối từng bộ lọc, chọn thẳng một lối vào gần với ý định xem rồi tinh tiếp ở sidebar.";
  const sortLabel = sortField === "modified.time"
    ? "Mới cập nhật"
    : sortField === "_id"
      ? "Mới thêm"
      : sortType === "desc"
        ? "Năm mới nhất"
        : "Năm cũ nhất";
  const isMobileSheetOpen = isAndroidCompact && mobileSheetState !== "closed";
  const closeMobileSheet = () => setMobileSheetState("closed");

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-detail-section cp-reveal mb-4 overflow-hidden p-0">
        <div className="relative isolate">
          {spotlightMovie && (
            <div
              className="absolute inset-0 bg-cover bg-center opacity-25"
              style={{ backgroundImage: `url(${getPosterUrl(spotlightMovie)})` }}
              aria-hidden="true"
            />
          )}
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(229,9,20,0.28),transparent_42%),linear-gradient(135deg,rgba(7,10,18,0.96),rgba(10,16,28,0.84))]" aria-hidden="true" />
          <div className="relative grid gap-4 p-4 sm:p-5 xl:grid-cols-[1.35fr_0.65fr]">
            <div>
              <p className="cp-eyebrow">Không gian khám phá</p>
              <h1 className="cp-title-page mt-1">{LIST_TYPE_LABELS[listType]}</h1>
              <p className="cp-subtitle mt-2 max-w-2xl">{catalogSummary}</p>

              <div className="mt-3 flex flex-wrap gap-2">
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

              <div className="mt-3 flex flex-wrap gap-2">
                <span className="cp-chip">{movies.length} phim trên trang</span>
                <span className="cp-chip">{activeFilterCount} bộ lọc</span>
                <span className="cp-chip">Trang {page}/{totalPages}</span>
                {appliedBadges.map((item) => (
                  <span key={item} className="cp-chip">{item}</span>
                ))}
                {appliedBadges.length === 0 && <span className="cp-chip">Đang duyệt theo cấu hình mặc định</span>}
              </div>
            </div>

            <div>
              {spotlightMovie ? (
                isAndroidCompact ? (
                  <Link
                    to={`/phim/${spotlightMovie.slug}`}
                    className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3 transition hover:border-white/20"
                  >
                    <div className="h-24 w-16 shrink-0 overflow-hidden rounded-xl">
                      <img
                        src={getPosterUrl(spotlightMovie)}
                        alt={spotlightTitle}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="cp-home-favorite-badge">Spotlight</span>
                      <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-white group-hover:text-cinema-accentSoft">{spotlightTitle}</h3>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-slate-400">
                        {spotlightEpisode && <span>{spotlightEpisode}</span>}
                        {getMovieDisplayYear(spotlightMovie) && <span>{getMovieDisplayYear(spotlightMovie)}</span>}
                        {spotlightMovie.country?.[0]?.name && <span>{spotlightMovie.country[0].name}</span>}
                      </div>
                    </div>
                  </Link>
                ) : (
                  <article className="cp-home-favorite-hero cp-catalog-favorite-hero group">
                    <div className="cp-home-favorite-hero__backdrop" style={{ backgroundImage: `url(${getPosterUrl(spotlightMovie)})` }} aria-hidden="true" />
                    <div className="cp-home-favorite-hero__poster">
                      <img
                        src={getPosterUrl(spotlightMovie)}
                        alt={spotlightTitle}
                        loading="lazy"
                      />
                    </div>
                    <div className="cp-home-favorite-hero__body cp-catalog-favorite-hero__body">
                      <span className="cp-home-favorite-badge">Spotlight của lượt duyệt</span>
                      <h3>{spotlightTitle}</h3>
                      <div className="cp-home-favorite-meta-row">
                        {getMovieDisplayYear(spotlightMovie) && <span>{getMovieDisplayYear(spotlightMovie)}</span>}
                        {spotlightMovie.quality && <span>{decodeUnicode(spotlightMovie.quality)}</span>}
                        {spotlightMovie.lang && <span>{decodeUnicode(spotlightMovie.lang)}</span>}
                        {spotlightEpisode && <span>{spotlightEpisode}</span>}
                        {spotlightMovie.country?.[0]?.name && <span>{spotlightMovie.country[0].name}</span>}
                      </div>
                      <p>
                        {spotlightOrigin
                          ? `Tên gốc: ${spotlightOrigin}. Mở nhanh để xem chi tiết và tiếp tục duyệt.`
                          : "Tiêu đề đang đứng đầu lượt duyệt hiện tại. Mở nhanh để xem chi tiết và tiếp tục khám phá."}
                      </p>
                      <div className="cp-home-favorite-actions">
                        <Link to={`/phim/${spotlightMovie.slug}`} className="cp-btn cp-btn-primary text-sm">
                          Mở chi tiết
                        </Link>
                        <Link to={`/tim-kiem?keyword=${encodeURIComponent(spotlightTitle)}`} className="cp-btn cp-btn-ghost text-sm">
                          Tìm theo tên
                        </Link>
                      </div>
                    </div>
                  </article>
                )
              ) : (
                <p className="mt-3 text-sm text-slate-400">Spotlight sẽ hiện khi danh sách phim tải xong.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="cp-detail-section cp-reveal mb-4 p-4 sm:p-5" style={{ animationDelay: "20ms" }}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="cp-eyebrow">Duyệt nhanh</p>
            <h2 className="mt-1 text-lg font-semibold text-white">Lối vào theo nhu cầu xem</h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-300">{quickBrowseSummary}</p>
          </div>
          <Link to="/tim-kiem" className="cp-btn cp-btn-ghost text-sm">
            {isAndroidCompact ? "Biết tên phim" : "Biết tên phim rồi"}
          </Link>
        </div>
        <div className="cp-catalog-quick-grid mt-4">
          {quickBrowseCards.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`cp-catalog-quick-card text-left ${item.active ? "cp-catalog-quick-card--active" : ""}`}
            >
              <span className="cp-catalog-quick-card__eyebrow">{item.eyebrow}</span>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <span className="cp-catalog-quick-card__cta">{item.actionLabel}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="cp-detail-section cp-reveal mb-4 p-4 sm:p-5" style={{ animationDelay: "25ms" }}>
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="cp-eyebrow">Lối vào nhanh</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Thể loại nên duyệt</h2>
              </div>
              {category && (
                <button type="button" onClick={() => setFilterParams({ category: "" })} className="cp-btn cp-btn-ghost text-xs">
                  Bỏ lọc thể loại
                </button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {featuredCategories.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => setFilterParams({ category: item.slug })}
                  className={`cp-chip transition ${category === item.slug ? "border-cinema-accent/60 bg-cinema-accent/15 text-white" : "hover:border-white/30 hover:text-white"}`}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="cp-eyebrow">Lối vào nhanh</p>
                <h2 className="mt-1 text-lg font-semibold text-white">Quốc gia nên duyệt</h2>
              </div>
              {country && (
                <button type="button" onClick={() => setFilterParams({ country: "" })} className="cp-btn cp-btn-ghost text-xs">
                  Bỏ lọc quốc gia
                </button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {featuredCountries.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => setFilterParams({ country: item.slug })}
                  className={`cp-chip transition ${country === item.slug ? "border-cinema-accent/60 bg-cinema-accent/15 text-white" : "hover:border-white/30 hover:text-white"}`}
                >
                  {item.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={`grid gap-5 ${isAndroidCompact ? "" : "lg:grid-cols-[280px_1fr] lg:items-start"}`}>
        {!isAndroidCompact && (
          <aside className="cp-studio-sidebar cp-reveal p-4 lg:sticky lg:top-24" style={{ animationDelay: "40ms" }}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <p className="cp-eyebrow">Bảng điều hướng</p>
                <h2 className="cp-title-section mt-1 text-base">Tùy chỉnh lượt duyệt</h2>
              </div>
              {activeFilterCount > 0 && (
                <button type="button" onClick={clearFilters} className="cp-btn cp-btn-ghost text-xs">
                  Xóa lọc
                </button>
              )}
            </div>

            <div className="cp-catalog-session-card mb-3">
              <p className="cp-catalog-session-card__eyebrow">Phiên duyệt hiện tại</p>
              <h3>{LIST_TYPE_LABELS[listType]}</h3>
              <p>
                {activeFilterLabels.length > 0
                  ? `Bạn đang thu hẹp theo ${activeFilterLabels.join(" · ")}.`
                  : "Bạn đang ở chế độ duyệt rộng, phù hợp để quét nhanh nhiều phim hơn."}
              </p>
              <div className="cp-catalog-session-card__chips">
                <span className="cp-chip">Sắp xếp: {sortLabel}</span>
                {activeFilterLabels.map((item) => (
                  <span key={item} className="cp-chip">{item}</span>
                ))}
              </div>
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

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-300">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Chuyển luồng</p>
                <p className="mt-2">Nếu bạn đã biết tên phim, quay về khu tìm kiếm để mở nhanh hơn.</p>
                <Link to="/tim-kiem" className="cp-btn cp-btn-ghost mt-3 w-full justify-center text-sm">
                  Mở tìm kiếm gọn
                </Link>
              </div>
            </div>
          </aside>
        )}

        <div className="min-w-0">
          {isAndroidCompact && (
            <>
              <div className="cp-catalog-session-card cp-reveal mb-4" style={{ animationDelay: "38ms" }}>
                <p className="cp-catalog-session-card__eyebrow">Phiên duyệt hiện tại</p>
                <h3>{LIST_TYPE_LABELS[listType]}</h3>
                <p>
                  {activeFilterLabels.length > 0
                    ? `Bạn đang thu hẹp theo ${activeFilterLabels.join(" · ")}.`
                    : "Đang duyệt rộng để quét nhanh nhiều phim hơn."}
                </p>
                <div className="cp-catalog-session-card__chips">
                  <span className="cp-chip">Sắp xếp: {sortLabel}</span>
                  <span className="cp-chip">Trang {page}/{totalPages}</span>
                  {activeFilterLabels.map((item) => (
                    <span key={item} className="cp-chip">{item}</span>
                  ))}
                </div>
              </div>

              <div className="cp-android-sticky-controls cp-reveal" style={{ animationDelay: "42ms" }}>
                <div className="cp-detail-section flex items-center gap-2 p-2">
                  <button type="button" onClick={() => setMobileSheetState("type")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                    Loại: {LIST_TYPE_LABELS[listType]}
                  </button>
                  <button type="button" onClick={() => setMobileSheetState("filters")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                    {activeFilterCount > 0 ? `Lọc (${activeFilterCount})` : "Lọc"}
                  </button>
                  <button type="button" onClick={() => setMobileSheetState("sort")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                    Sắp xếp
                  </button>
                </div>
              </div>
            </>
          )}

          <div className="cp-detail-section cp-reveal mb-4 flex flex-wrap items-center justify-between gap-3 p-4" style={{ animationDelay: "60ms" }}>
            <div>
              <p className="text-sm text-slate-300">
                Trang <span className="font-semibold text-white">{page}</span> / {totalPages}
                {movies.length > 0 && <span className="text-slate-500"> · {movies.length} phim trong lượt duyệt này</span>}
              </p>
              {activeFilterLabels.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {activeFilterLabels.map((item) => (
                    <span key={item} className="cp-chip">{item}</span>
                  ))}
                </div>
              )}
            </div>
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
            <div className="cp-catalog-gallery">
              <div className="cp-catalog-gallery__head">
                <div>
                  <p className="cp-eyebrow">Danh sách đang hiển thị</p>
                  <h2 className="mt-1 text-xl font-semibold text-white">Kho phim của lượt duyệt này</h2>
                </div>
                <div className="cp-catalog-gallery__meta">
                  <span>{movies.length} phim</span>
                  <span>{LIST_TYPE_LABELS[listType]}</span>
                </div>
              </div>
              {isAndroidCompact ? (
                <div className="grid grid-cols-2 gap-3">
                  {movies.map((movie) => (
                    <MovieCard key={`${movie.slug}-${movie._id ?? ""}`} movie={movie} compact />
                  ))}
                </div>
              ) : (
                <div className="cp-catalog-gallery__poster-grid">
                  {movies.slice(0, 12).map((movie) => {
                    const title = decodeUnicode(movie.name || movie.origin_name || movie.slug);
                    const origin = decodeUnicode(movie.origin_name || movie.original_name || "");
                    const episode = movie.current_episode || movie.episode_current || "";

                    return (
                      <Link
                        key={`${movie.slug}-${movie._id ?? ""}`}
                        to={`/phim/${movie.slug}`}
                        className="cp-catalog-film group"
                      >
                        <div className="cp-catalog-film__poster-wrap">
                          <img
                            src={getPosterUrl(movie)}
                            alt={title}
                            className="cp-catalog-film__poster"
                            loading="lazy"
                          />
                          <div className="cp-catalog-film__shade" />
                          <div className="cp-catalog-film__badges">
                            {episode && <span className="cp-chip">{formatEpisodeLabel(episode)}</span>}
                            {getMovieDisplayYear(movie) && <span className="cp-chip">{getMovieDisplayYear(movie)}</span>}
                          </div>
                        </div>
                        <div className="cp-catalog-film__body">
                          <h3 className="cp-catalog-film__title">{title}</h3>
                          {origin && <p className="cp-catalog-film__origin">{origin}</p>}
                          <div className="cp-catalog-film__meta">
                            {movie.quality && <span>{decodeUnicode(movie.quality)}</span>}
                            {movie.lang && <span>{decodeUnicode(movie.lang)}</span>}
                            {movie.country?.[0]?.name && <span>{movie.country[0].name}</span>}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isMobileSheetOpen && (
        <div className="cp-android-sheet-backdrop" role="presentation" onClick={closeMobileSheet}>
          <div className="cp-android-sheet" role="dialog" aria-modal="true" aria-label="Bộ điều khiển duyệt phim" onClick={(event) => event.stopPropagation()}>
            <div className="cp-android-sheet__grip" aria-hidden="true" />
            <div className="cp-android-sheet__head">
              <div>
                <p className="cp-eyebrow">Android browse</p>
                <h2 className="cp-android-sheet__title">
                  {mobileSheetState === "type" ? "Chọn luồng duyệt" : mobileSheetState === "sort" ? "Sắp xếp danh sách" : "Lọc danh sách"}
                </h2>
              </div>
              <button type="button" onClick={closeMobileSheet} className="cp-notification-close" aria-label="Đóng bộ điều khiển duyệt phim">
                ×
              </button>
            </div>

            {mobileSheetState === "type" && (
              <div className="space-y-2">
                {LIST_TYPE_OPTIONS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      navigate(`/danh-sach/${value}`);
                      closeMobileSheet();
                    }}
                    className={`cp-android-sheet-option ${listType === value ? "is-active" : ""}`}
                  >
                    <span>{label}</span>
                    <span>{listType === value ? "Đang dùng" : "Mở"}</span>
                  </button>
                ))}
              </div>
            )}

            {mobileSheetState === "sort" && (
              <div className="space-y-2">
                {[
                  { value: "modified.time:desc", label: "Mới cập nhật" },
                  { value: "_id:desc", label: "Mới thêm" },
                  { value: "year:desc", label: "Năm mới nhất" },
                  { value: "year:asc", label: "Năm cũ nhất" },
                ].map((option) => {
                  const active = `${sortField}:${sortType}` === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        const [nextField, nextType] = option.value.split(":");
                        setFilterParams({ sort_field: nextField, sort_type: nextType });
                        closeMobileSheet();
                      }}
                      className={`cp-android-sheet-option ${active ? "is-active" : ""}`}
                    >
                      <span>{option.label}</span>
                      <span>{active ? "Đang dùng" : "Chọn"}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {mobileSheetState === "filters" && (
              <div className="space-y-3">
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

                <div className="flex gap-2">
                  <button type="button" onClick={clearFilters} className="cp-btn cp-btn-ghost flex-1 justify-center">
                    Xóa lọc
                  </button>
                  <button type="button" onClick={closeMobileSheet} className="cp-btn cp-btn-primary flex-1 justify-center">
                    Xong
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
