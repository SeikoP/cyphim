import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AndroidDiscoveryShell } from "../components/AndroidDiscoveryShell";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { useSettings } from "../contexts/SettingsContext";
import {
  createAndroidNavigationOrigin,
  getLocationHref,
  navigateBackWithFallback,
  useAndroidBackHandler,
} from "../lib/android-navigation";
import {
  useAndroidDiscoverySession,
  type AndroidDiscoverySearchType,
  type AndroidDiscoverySourceKind,
} from "../lib/android-discovery-session";
import type { MobileFilterSheetState } from "../lib/app-chrome";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode, getPosterUrl, getTaxonomyOptions, searchMovies, type TaxonomyOption } from "../services/api";
import { buildCatalogBrowseHref } from "../services/personalization";
import { formatEpisodeLabel } from "../services/text";
import type { Movie } from "../types/movie";

function detectMovieType(movie: Movie): "phim-le" | "phim-bo" | "hoat-hinh" {
  const cats = (movie.category || []).map((c) => c.slug);
  if (cats.includes("hoat-hinh")) return "hoat-hinh";
  const eps = movie.total_episodes ?? 0;
  const cur = String(movie.current_episode || movie.episode_current || "");
  if (eps === 1 || cur.toLowerCase().includes("full")) return "phim-le";
  return "phim-bo";
}

type FilterType = "tat-ca" | "phim-le" | "phim-bo" | "hoat-hinh";
type SortBy = "lien-quan" | "moi-nhat" | "ten-az";

const TYPE_TABS: { key: FilterType; label: string }[] = [
  { key: "tat-ca", label: "Tất cả" },
  { key: "phim-le", label: "Phim lẻ" },
  { key: "phim-bo", label: "Phim bộ" },
  { key: "hoat-hinh", label: "Hoạt hình" },
];

const SEARCH_SUGGESTIONS = ["One Piece", "Detective Conan", "Breaking Bad", "Anime", "Trung Quốc"];

const SEARCH_SORT_OPTIONS: Array<{ value: SortBy; label: string }> = [
  { value: "lien-quan", label: "Liên quan nhất" },
  { value: "moi-nhat", label: "Mới nhất" },
  { value: "ten-az", label: "Tên A→Z" },
];

interface SearchPageProps {
  androidDiscoveryPreset?: {
    title?: string;
    summary?: string;
    keyword?: string;
    sourceKind?: AndroidDiscoverySourceKind;
  };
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

function mapSessionSortToView(sortField: string, sortType: string): SortBy {
  if (sortType === "asc") return "ten-az";
  if (sortField === "year" || sortField === "_id") return "moi-nhat";
  return "lien-quan";
}

function mapViewSortToSession(sortBy: SortBy) {
  if (sortBy === "ten-az") {
    return { sortField: "modified.time" as const, sortType: "asc" as const };
  }
  if (sortBy === "moi-nhat") {
    return { sortField: "year" as const, sortType: "desc" as const };
  }
  return { sortField: "modified.time" as const, sortType: "desc" as const };
}

export function SearchPage({ androidDiscoveryPreset }: SearchPageProps) {
  const [params] = useSearchParams();
  const keyword = androidDiscoveryPreset?.keyword ?? (params.get("keyword") || "");
  const [inputKeyword, setInputKeyword] = useState(keyword);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<TaxonomyOption[]>([]);
  const [countryOptions, setCountryOptions] = useState<TaxonomyOption[]>([]);
  const [desktopActiveType, setDesktopActiveType] = useState<FilterType>("tat-ca");
  const [desktopSortBy, setDesktopSortBy] = useState<SortBy>("lien-quan");
  const [mobileSheetState, setMobileSheetState] = useState<MobileFilterSheetState>("closed");
  const navigate = useNavigate();
  const location = useLocation();
  const runtimeStatus = useRuntimeStatus();
  const { settings } = useSettings();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const defaultCatalogHref = useMemo(() => buildCatalogBrowseHref({
    listType: settings.catalog_default_list_type,
    sortField: settings.catalog_default_sort_field,
    sortType: settings.catalog_default_sort_type,
    country: settings.catalog_default_country,
    category: settings.catalog_default_category,
  }), [
    settings.catalog_default_category,
    settings.catalog_default_country,
    settings.catalog_default_list_type,
    settings.catalog_default_sort_field,
    settings.catalog_default_sort_type,
  ]);
  const androidOrigin = useMemo(
    () => createAndroidNavigationOrigin("search", getLocationHref(location)),
    [location]
  );

  const {
    session,
    patchSession,
    clearUnlocked,
  } = useAndroidDiscoverySession(Boolean(isAndroidCompact), {
    sourceKind: androidDiscoveryPreset?.sourceKind || (androidDiscoveryPreset?.keyword ? "keyword" : "search"),
    keyword,
  });

  const activeType = (isAndroidCompact ? session.searchType : desktopActiveType) as FilterType;
  const sortBy = isAndroidCompact ? mapSessionSortToView(session.sortField, session.sortType) : desktopSortBy;
  const yearFilter = isAndroidCompact ? session.year : "";
  const categoryFilter = isAndroidCompact ? session.category : "";
  const countryFilter = isAndroidCompact ? session.country : "";

  useEffect(() => {
    setInputKeyword(keyword);
  }, [keyword]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const effectiveKeyword = keyword.trim();
      if (!effectiveKeyword) {
        setMovies([]);
        return;
      }

      setLoading(true);
      try {
        const items = await searchMovies(effectiveKeyword);
        if (!cancelled) setMovies(items);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [keyword]);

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

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = inputKeyword.trim();
    if (!next) return;
    if (isAndroidCompact) {
      patchSession({ keyword: next });
    }
    navigate(`/tim-kiem?keyword=${encodeURIComponent(next)}`);
  };

  const typeCounts = useMemo(() => {
    const counts: Record<FilterType, number> = { "tat-ca": movies.length, "phim-le": 0, "phim-bo": 0, "hoat-hinh": 0 };
    movies.forEach((movie) => {
      counts[detectMovieType(movie)] += 1;
    });
    return counts;
  }, [movies]);

  const filtered = useMemo(() => {
    let result = movies;
    if (activeType !== "tat-ca") {
      result = result.filter((movie) => detectMovieType(movie) === activeType);
    }
    if (yearFilter) {
      result = result.filter((movie) => getMovieDisplayYear(movie) === yearFilter);
    }
    if (categoryFilter) {
      result = result.filter((movie) => (movie.category || []).some((item) => item.slug === categoryFilter));
    }
    if (countryFilter) {
      result = result.filter((movie) => (movie.country || []).some((item) => item.slug === countryFilter));
    }

    if (sortBy === "moi-nhat") {
      result = [...result].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    } else if (sortBy === "ten-az") {
      result = [...result].sort((a, b) => decodeUnicode(a.name || "").localeCompare(decodeUnicode(b.name || ""), "vi"));
    }

    return result;
  }, [activeType, categoryFilter, countryFilter, movies, sortBy, yearFilter]);

  const featuredCategories = categoryOptions.slice(0, 8);
  const featuredCountries = countryOptions
    .filter((item) => ["han-quoc", "trung-quoc", "nhat-ban", "au-my", "thai-lan", "viet-nam"].includes(item.slug))
    .slice(0, 6);
  const visibleTypeTabs = isAndroidCompact ? TYPE_TABS.filter((tab) => tab.key !== "hoat-hinh") : TYPE_TABS;
  const searchIntent = keyword.trim();
  const activeFilterCount = [yearFilter, categoryFilter, countryFilter].filter(Boolean).length;
  const activeSearchTypeLabel = visibleTypeTabs.find((tab) => tab.key === activeType)?.label || "Tất cả";
  const activeSearchFilterLabels = [
    yearFilter ? `Năm ${yearFilter}` : "",
    categoryOptions.find((item) => item.slug === categoryFilter)?.name || "",
    countryOptions.find((item) => item.slug === countryFilter)?.name || "",
  ].filter(Boolean) as string[];
  const searchSessionTitle = searchIntent ? `Kết quả cho "${searchIntent}"` : "Khám phá theo tên phim";
  const searchSessionSummary = searchIntent
    ? activeFilterCount > 0 || activeType !== "tat-ca"
      ? `Đã giữ lại ${filtered.length}/${movies.length} kết quả theo ${[activeSearchTypeLabel !== "Tất cả" ? activeSearchTypeLabel : "", ...activeSearchFilterLabels].filter(Boolean).join(" · ")}.`
      : `Đang hiện ${filtered.length} kết quả gần nhất để bạn mở phim nhanh.`
    : "Gõ tên phim nếu đã biết đích, hoặc dùng quick filters để đi vào đúng nhánh xem.";
  const searchSessionChips = [
    `${filtered.length} kết quả`,
    activeSearchTypeLabel,
    ...activeSearchFilterLabels,
  ];
  const resultLabel = searchIntent ? `"${searchIntent}"` : "không có từ khóa";
  const heroSummary = isAndroidCompact
    ? "Nhập tên phim để mở nhanh. Lọc sâu và dạo theo gu được giữ ở khu Khám phá."
    : "Khi đã biết mình muốn xem gì, chỉ cần nhập tên phim. Luồng này được giữ gọn để bạn mở đúng phim nhanh hơn, còn phần lọc sâu được chuyển sang khu khám phá.";
  const exploreSummary = isAndroidCompact
    ? "Nếu chưa nhớ rõ tên phim, hãy sang Khám phá để đi theo thể loại, quốc gia và nhịp cập nhật."
    : "Tìm kiếm dùng để tới đích nhanh. Khám phá là nơi bạn đi vòng, đổi gu, lọc theo quốc gia, thể loại, năm và nhịp cập nhật như đang dạo một thư viện phim.";

  const androidTitle = androidDiscoveryPreset?.title || "Khám phá phim";
  const androidSummary = androidDiscoveryPreset?.summary || "Tìm theo tên, đổi loại phim, rồi siết thêm bộ lọc trong cùng một màn hình.";
  const isMobileSheetOpen = isAndroidCompact && mobileSheetState !== "closed";
  const closeMobileSheet = () => setMobileSheetState("closed");
  const heroMovie = filtered[0] ?? movies[0] ?? null;
  const heroPosterUrl = heroMovie ? getPosterUrl(heroMovie) : "";
  const heroMeta = [
    searchIntent ? `${movies.length} kết quả gốc` : "Theo tên phim",
    activeSearchTypeLabel !== "Tất cả" ? activeSearchTypeLabel : "",
    activeFilterCount > 0 ? `${activeFilterCount} bộ lọc` : "",
  ].filter(Boolean) as string[];
  const dynamicSuggestions = useMemo(() => {
    if (searchIntent && movies.length > 0) {
      const topCategories = Array.from(new Map(
        movies.flatMap((movie) => (movie.category || []).map((item) => [item.slug, item.name] as const))
      ).entries()).slice(0, 2);
      const topCountries = Array.from(new Map(
        movies.flatMap((movie) => (movie.country || []).map((item) => [item.slug, item.name] as const))
      ).entries()).slice(0, 2);
      const yearCandidates = Array.from(new Set(movies.map((movie) => getMovieDisplayYear(movie)).filter(Boolean))).sort((a, b) => Number(b) - Number(a));
      return [
        ...topCategories.map(([slug, name]) => ({
          label: name,
          onClick: () => patchSession({ category: slug }),
        })),
        ...topCountries.map(([slug, name]) => ({
          label: name,
          onClick: () => patchSession({ country: slug }),
        })),
        ...(yearCandidates[0]
          ? [{
              label: `Năm ${yearCandidates[0]}`,
              onClick: () => patchSession({ year: yearCandidates[0] }),
            }]
          : []),
      ];
    }

    return [
      ...featuredCategories.slice(0, 2).map((item) => ({
        label: item.name,
        onClick: () => navigate(`/the-loai/${item.slug}`),
      })),
      ...featuredCountries.slice(0, 2).map((item) => ({
        label: item.name,
        onClick: () => navigate(`/quoc-gia/${item.slug}`),
      })),
      ...SEARCH_SUGGESTIONS.slice(0, 2).map((item) => ({
        label: item,
        onClick: () => navigate(`/tim-kiem?keyword=${encodeURIComponent(item)}`),
      })),
    ].slice(0, 5);
  }, [featuredCategories, featuredCountries, movies, navigate, patchSession, searchIntent]);

  const activeFilterNodes = (activeType !== "tat-ca" || activeFilterCount > 0) ? (
    <div className="flex flex-wrap gap-2">
      {activeType !== "tat-ca" && (
        <button
          type="button"
          onClick={() => patchSession({ searchType: "tat-ca" })}
          className="cp-chip cp-chip-active"
        >
          {activeSearchTypeLabel} ×
        </button>
      )}
      {yearFilter && (
        <button type="button" onClick={() => patchSession({ year: "" })} className="cp-chip cp-chip-active">
          Năm {yearFilter} ×
        </button>
      )}
      {categoryFilter && (
        <button type="button" onClick={() => patchSession({ category: "" })} className="cp-chip cp-chip-active">
          {categoryOptions.find((item) => item.slug === categoryFilter)?.name || categoryFilter} ×
        </button>
      )}
      {countryFilter && (
        <button type="button" onClick={() => patchSession({ country: "" })} className="cp-chip cp-chip-active">
          {countryOptions.find((item) => item.slug === countryFilter)?.name || countryFilter} ×
        </button>
      )}
      <button type="button" onClick={clearUnlocked} className="cp-chip cp-chip-reset">
        Xóa lọc
      </button>
    </div>
  ) : null;

  useAndroidBackHandler(Boolean(isAndroidCompact), () => navigateBackWithFallback(navigate, defaultCatalogHref));

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      {isAndroidCompact ? (
        <AndroidDiscoveryShell
          eyebrow="Khám phá"
          title={androidTitle}
          summary={androidSummary}
          heroPosterUrl={heroPosterUrl}
          heroMeta={heroMeta}
          searchValue={inputKeyword}
          onSearchChange={setInputKeyword}
          onSearchSubmit={onSubmit}
          suggestions={dynamicSuggestions}
          controls={(
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setMobileSheetState("type")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                Loại: {activeSearchTypeLabel}
              </button>
              <button type="button" onClick={() => setMobileSheetState("filters")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                {activeFilterCount > 0 ? `Lọc (${activeFilterCount})` : "Lọc"}
              </button>
              <button type="button" onClick={() => setMobileSheetState("sort")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                Sắp xếp
              </button>
            </div>
          )}
          sessionTitle={searchSessionTitle}
          sessionSummary={searchSessionSummary}
          sessionChips={searchSessionChips}
          activeFilters={activeFilterNodes}
        >
          <div />
        </AndroidDiscoveryShell>
      ) : (
        <div className="cp-search-hero cp-reveal">
          <div className="cp-search-hero__backdrop" aria-hidden="true" />
          <div className="cp-search-hero__content">
            <div>
              <p className="cp-eyebrow">Kho tìm kiếm điện ảnh</p>
              <h1 className="cp-title-page mt-2">Tìm kiếm phim</h1>
              <p className="cp-search-hero__summary">{heroSummary}</p>
            </div>

            <form onSubmit={onSubmit} className="cp-search-command">
              <div className="cp-search-command__input-wrap">
                <span className="cp-search-command__icon">⌕</span>
                <input
                  value={inputKeyword}
                  onChange={(event) => setInputKeyword(event.target.value)}
                  placeholder="Tên Việt hoặc tên gốc..."
                  className="cp-input cp-search-command__input"
                  aria-label="Từ khóa tìm kiếm"
                />
              </div>
              <button type="submit" aria-label="Tìm kiếm" className="cp-btn cp-btn-primary shrink-0 px-5">
                Tìm phim
              </button>
              <Link to={defaultCatalogHref} className="cp-btn cp-btn-ghost shrink-0">
                Mở khám phá
              </Link>
            </form>

            <div className="cp-search-suggestions">
              {SEARCH_SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => navigate(`/tim-kiem?keyword=${encodeURIComponent(item)}`)}
                  className="cp-chip"
                >
                  {item}
                </button>
              ))}
            </div>

            <div className="cp-search-stat-strip">
              <div>
                <span>Tổng kết quả</span>
                <strong>{movies.length}</strong>
              </div>
              <div>
                <span>Sau lọc</span>
                <strong>{filtered.length}</strong>
              </div>
              <div>
                <span>Điểm đến duyệt</span>
                <strong>{featuredCategories.length + featuredCountries.length}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isAndroidCompact && (
        <div className="cp-detail-section cp-reveal mb-5 p-4 sm:p-5" style={{ animationDelay: "35ms" }}>
          <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <p className="cp-eyebrow">Khám phá có chiều sâu hơn</p>
              <h2 className="mt-2 text-xl font-semibold text-white">Duyệt phim theo nhánh thay vì nhồi bộ lọc vào tìm kiếm</h2>
              <p className="mt-2 text-sm text-slate-300">{exploreSummary}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={defaultCatalogHref} className="cp-btn cp-btn-primary text-sm">
                  Duyệt phim mới cập nhật
                </Link>
                <Link to="/danh-sach/phim-bo" className="cp-btn cp-btn-ghost text-sm">
                  Duyệt phim bộ
                </Link>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Thể loại nổi bật</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {featuredCategories.map((item) => (
                    <Link key={item.slug} to={`/the-loai/${item.slug}`} className="cp-chip transition hover:border-cinema-accent/60 hover:text-white">
                      {item.name}
                    </Link>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">Quốc gia nổi bật</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {featuredCountries.map((item) => (
                    <Link key={item.slug} to={`/quoc-gia/${item.slug}`} className="cp-chip transition hover:border-cinema-accent/60 hover:text-white">
                      {item.name}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {loading && <LoadingSkeleton rows={5} className="mb-4" />}

      {!loading && searchIntent && movies.length > 0 && (
        <div>
          <div className="cp-search-results-head cp-reveal" style={{ animationDelay: "105ms" }}>
            <div>
              <p className="cp-eyebrow">Kết quả hiện tại</p>
              <h2 className="mt-2 text-xl font-semibold text-white">
                {filtered.length} mục cho {resultLabel}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {filtered.length !== movies.length ? `${movies.length} kết quả gốc, đã thu gọn theo loại phim.` : "Danh sách đang để gọn, ưu tiên độ liên quan và khả năng mở phim nhanh."}
              </p>
            </div>
            {!isAndroidCompact ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(event) => setDesktopSortBy(event.target.value as SortBy)}
                  className="cp-select min-w-[160px]"
                  aria-label="Sắp xếp kết quả"
                >
                  <option value="lien-quan">Liên quan nhất</option>
                  <option value="moi-nhat">Mới nhất</option>
                  <option value="ten-az">Tên A→Z</option>
                </select>
                <Link to={defaultCatalogHref} className="cp-btn cp-btn-ghost text-sm">
                  Muốn lọc sâu hơn? Sang khám phá
                </Link>
              </div>
            ) : (
              <span className="cp-chip cp-chip-soft">Đang dùng session Android</span>
            )}
          </div>

          {!isAndroidCompact && (
            <div className="mb-4 mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Lọc theo loại phim">
              {visibleTypeTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeType === tab.key}
                  onClick={() => setDesktopActiveType(tab.key)}
                  className={`cp-btn transition ${activeType === tab.key ? "cp-btn-primary" : "bg-white/[0.06] text-slate-100 hover:bg-white/10"}`}
                >
                  {tab.label}
                  <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeType === tab.key ? "bg-white/20" : "bg-white/10 text-slate-400"}`}>
                    {typeCounts[tab.key]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="cp-search-empty px-4 py-5 text-sm text-slate-300">
              Không có phim nào khớp với nhóm kết quả hiện tại.
            </div>
          ) : (
            <div className={`grid gap-3 ${isAndroidCompact ? "grid-cols-1" : "sm:grid-cols-2 2xl:grid-cols-3"}`}>
              {filtered.map((movie) => {
                const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
                const origin = decodeUnicode(movie.origin_name || movie.original_name || "");
                const episode = formatEpisodeLabel(movie.current_episode || movie.episode_current || "");
                const type = detectMovieType(movie);
                const displayYear = getMovieDisplayYear(movie);
                const typeLabel = type === "phim-le" ? "Phim lẻ" : type === "hoat-hinh" ? "Hoạt hình" : "Phim bộ";
                const typeColor = type === "phim-le" ? "bg-blue-500/20 text-blue-300" : type === "hoat-hinh" ? "bg-purple-500/20 text-purple-300" : "bg-green-500/20 text-green-300";

                return (
                  <button
                    key={`${movie.slug}-${movie._id ?? ""}`}
                    type="button"
                    onClick={() => navigate(`/phim/${movie.slug}`, { state: { androidOrigin } })}
                    className={`cp-search-card group text-left transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cinema-accent ${isAndroidCompact ? "cp-search-card--android-rich p-3" : "p-3"}`}
                  >
                    <div className={`relative shrink-0 ${isAndroidCompact ? "h-28 w-20" : "h-28 w-20"}`}>
                      <img
                        src={getPosterUrl(movie)}
                        alt={title}
                        className="h-full w-full rounded-lg object-cover"
                        loading="lazy"
                      />
                      <span className={`absolute bottom-0.5 left-0.5 rounded px-1 py-0.5 text-[9px] font-semibold ${typeColor}`}>
                        {typeLabel}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className={`font-semibold text-white transition group-hover:text-cinema-accentSoft ${isAndroidCompact ? "line-clamp-2 text-[0.92rem]" : "line-clamp-2 text-sm"}`}>{title}</p>
                        <span className="cp-search-card__cta">Mở</span>
                      </div>
                      {!isAndroidCompact && origin && <p className="mt-0.5 truncate text-xs text-slate-400">{origin}</p>}
                      {episode && <p className={`text-slate-400 ${isAndroidCompact ? "mt-1 text-[11px]" : "mt-1 text-xs"}`}>{episode}</p>}
                      <div className="mt-2 flex flex-wrap gap-1">
                        {displayYear && <span className="cp-chip">{displayYear}</span>}
                        {isAndroidCompact && (movie.country || []).slice(0, 1).map((country) => (
                          <span key={country.slug} className="cp-chip">{country.name}</span>
                        ))}
                        {!isAndroidCompact && movie.quality && <span className="cp-chip">{decodeUnicode(movie.quality)}</span>}
                        {!isAndroidCompact && movie.lang && <span className="cp-chip">{decodeUnicode(movie.lang)}</span>}
                        {!isAndroidCompact && (movie.country || []).slice(0, 1).map((country) => (
                          <span key={country.slug} className="cp-chip">{country.name}</span>
                        ))}
                        {typeof movie.tmdb?.vote_average === "number" && <span className="cp-chip">TMDB {movie.tmdb.vote_average.toFixed(1)}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!loading && keyword.trim() && movies.length === 0 && (
        <div className="cp-search-empty px-4 py-5 text-sm text-slate-300">
          <p className="mb-3">
            Không tìm thấy phim nào cho <span className="font-semibold text-white">"{keyword}"</span>.
          </p>
          <div className="space-y-2 text-xs">
            <p className="font-semibold text-white">Gợi ý:</p>
            <ul className="list-inside list-disc space-y-1 text-slate-400">
              <li>Rút gọn từ khóa hoặc thử tên gốc.</li>
              <li>Nếu bạn chỉ nhớ gu phim, hãy sang khu khám phá để duyệt theo thể loại hoặc quốc gia.</li>
              <li>Thử không dấu hoặc chỉ nhập phần chính của tiêu đề.</li>
            </ul>
          </div>
        </div>
      )}

      {!keyword.trim() && (
        <div className="cp-search-empty px-4 py-8 text-center text-slate-400">
          <p className="mb-3 text-4xl">⌕</p>
          <p className="text-sm">Nhập tên phim để bắt đầu, rồi tinh tiếp bằng loại phim, bộ lọc hoặc sắp xếp ngay trên cùng màn.</p>
        </div>
      )}

      {isMobileSheetOpen && (
        <div className="cp-android-sheet-backdrop" role="presentation" onClick={closeMobileSheet}>
          <div className="cp-android-sheet" role="dialog" aria-modal="true" aria-label="Bộ điều khiển khám phá" onClick={(event) => event.stopPropagation()}>
            <div className="cp-android-sheet__grip" aria-hidden="true" />
            <div className="cp-android-sheet__head">
              <div>
                <p className="cp-eyebrow">Android discovery</p>
                <h2 className="cp-android-sheet__title">
                  {mobileSheetState === "type" ? "Loại phim" : mobileSheetState === "sort" ? "Sắp xếp kết quả" : "Lọc kết quả"}
                </h2>
              </div>
              <button type="button" onClick={closeMobileSheet} className="cp-notification-close" aria-label="Đóng bộ điều khiển khám phá">
                ×
              </button>
            </div>

            {mobileSheetState === "type" && (
              <div className="space-y-2">
                {visibleTypeTabs.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      patchSession({ searchType: tab.key as AndroidDiscoverySearchType });
                      closeMobileSheet();
                    }}
                    className={`cp-android-sheet-option ${activeType === tab.key ? "is-active" : ""}`}
                  >
                    <span>{tab.label}</span>
                    <span>{typeCounts[tab.key]} phim</span>
                  </button>
                ))}
              </div>
            )}

            {mobileSheetState === "sort" && (
              <div className="space-y-2">
                {SEARCH_SORT_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      patchSession(mapViewSortToSession(option.value));
                      closeMobileSheet();
                    }}
                    className={`cp-android-sheet-option ${sortBy === option.value ? "is-active" : ""}`}
                  >
                    <span>{option.label}</span>
                    <span>{sortBy === option.value ? "Đang dùng" : "Chọn"}</span>
                  </button>
                ))}
              </div>
            )}

            {mobileSheetState === "filters" && (
              <div className="space-y-3">
                <select
                  value={yearFilter}
                  onChange={(event) => patchSession({ year: event.target.value })}
                  className="cp-select"
                  aria-label="Lọc theo năm"
                >
                  <option value="">Tất cả năm</option>
                  {Array.from(new Set(movies.map((movie) => getMovieDisplayYear(movie)).filter(Boolean))).sort((a, b) => Number(b) - Number(a)).map((yearOption) => (
                    <option key={yearOption} value={yearOption}>
                      {yearOption}
                    </option>
                  ))}
                </select>

                <select
                  value={categoryFilter}
                  onChange={(event) => patchSession({ category: event.target.value })}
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
                  value={countryFilter}
                  onChange={(event) => patchSession({ country: event.target.value })}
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
                  <button type="button" onClick={clearUnlocked} className="cp-btn cp-btn-ghost flex-1 justify-center">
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
