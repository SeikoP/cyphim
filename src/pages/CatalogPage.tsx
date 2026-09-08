import { useCallback, useEffect, useMemo, useState, type CSSProperties, type SyntheticEvent } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AndroidBottomSheet } from "../components/AndroidBottomSheet";
import { AndroidDiscoveryShell } from "../components/AndroidDiscoveryShell";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { getLocationHref, navigateBackWithFallback, useAndroidBackHandler } from "../lib/android-navigation";
import { useAndroidDiscoverySession } from "../lib/android-discovery-session";
import type { MobileFilterSheetState } from "../lib/app-chrome";
import { useSettings } from "../contexts/SettingsContext";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode } from "../services/text";
import { getPosterUrl } from "../services/poster";
import { getTaxonomyOptions } from "../services/phimapi/catalog";
import { buildCatalogBrowseHref } from "../services/personalization";
import { formatEpisodeLabel } from "../services/text";
import type { Movie } from "../types/movie";
import type { CatalogBrowseFilters, CatalogLanguage, CatalogListType, CatalogSortField, CatalogSortType, TaxonomyOption } from "../types/phimapi";
import { AndroidBrowseControlCard } from "./catalog/AndroidBrowseControlCard";
import { useCatalogMovies } from "./catalog/useCatalogMovies";
import { useReleaseYears } from "./catalog/useReleaseYears";


const LIST_TYPE_LABELS: Record<CatalogListType, string> = {
  "phim-moi-cap-nhat": "Mới cập nhật",
  "phim-bo": "Phim bộ",
  "phim-le": "Phim lẻ",
  "hoat-hinh": "Hoạt hình",
  "tv-shows": "TV Shows",
  "subteam": "Subteam",
};

const LIST_TYPE_OPTIONS = Object.entries(LIST_TYPE_LABELS) as Array<[CatalogListType, string]>;
const FEATURED_CATEGORY_SLUGS = ["hanh-dong", "tinh-cam", "co-trang", "kinh-di", "hoat-hinh", "vien-tuong", "bi-an", "phieu-luu"];
const FEATURED_COUNTRY_SLUGS = ["trung-quoc", "han-quoc", "nhat-ban", "au-my", "thai-lan", "viet-nam"];

function isValidListType(value: string): value is CatalogListType {
  return value in LIST_TYPE_LABELS;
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

function getSortLabel(sortField: CatalogSortField, sortType: CatalogSortType): string {
  if (sortField === "modified.time") return "Mới cập nhật";
  if (sortField === "_id") return "Mới thêm";
  return sortType === "desc" ? "Năm mới nhất" : "Năm cũ nhất";
}

function getAndroidMovieTypeLabel(movie: Movie): string {
  const categorySlugs = (movie.category || []).map((item) => item.slug);
  if (categorySlugs.includes("hoat-hinh")) return "Hoạt hình";
  const episodeCount = movie.total_episodes ?? 0;
  const currentEpisode = String(movie.current_episode || movie.episode_current || "").toLowerCase();
  if (episodeCount === 1 || currentEpisode.includes("full")) return "Phim lẻ";
  return "Phim bộ";
}

function getMoviePosterCandidates(movie: Movie): string[] {
  return Array.from(new Set(
    [movie.poster_url, movie.thumb_url, getPosterUrl(movie)]
      .map((url) => String(url || "").trim())
      .filter(Boolean)
  ));
}

function handleMoviePosterError(event: SyntheticEvent<HTMLImageElement>, candidates: string[]) {
  const image = event.currentTarget;
  const currentIndex = Number(image.dataset.posterIndex || "0");
  const nextIndex = currentIndex + 1;
  const nextUrl = candidates[nextIndex];
  if (nextUrl) {
    image.dataset.posterIndex = String(nextIndex);
    image.src = nextUrl;
    return;
  }
  image.style.visibility = "hidden";
}

interface CatalogPageProps {
  androidDiscoveryPreset?: {
    title?: string;
    summary?: string;
    listType?: CatalogListType;
    forcedFilters?: Partial<CatalogBrowseFilters>;
    browseRootHref?: string;
    sourceKind?: "catalog" | "category" | "country";
  };
}

function AndroidCatalogMoviePoster({ movie }: { movie: Movie }) {
  const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
  const episode = formatEpisodeLabel(movie.current_episode || movie.episode_current || "");
  const year = getMovieDisplayYear(movie);
  const badge = episode || year || getAndroidMovieTypeLabel(movie);
  const genre = movie.category?.[0]?.name || getAndroidMovieTypeLabel(movie);
  const posterCandidates = getMoviePosterCandidates(movie);
  const poster = posterCandidates[0] || "";

  return (
    <Link to={`/phim/${movie.slug}`} className="cp-android-discovery-poster-card group">
      <div className="cp-android-discovery-poster-card__media">
        {poster ? (
          <img
            src={poster}
            alt={title}
            loading="eager"
            decoding="async"
            data-poster-index="0"
            onError={(event) => handleMoviePosterError(event, posterCandidates)}
          />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-[10px] text-slate-500">Không có ảnh</div>
        )}
        <div className="cp-android-discovery-poster-card__shade" />
        {badge && <span className="cp-android-discovery-poster-card__badge">{badge}</span>}
        <div className="cp-android-discovery-poster-card__info">
          <h3>{title}</h3>
          {genre && <p className="cp-android-discovery-poster-card__genre">{genre}</p>}
        </div>
      </div>
    </Link>
  );
}

export function CatalogPage({ androidDiscoveryPreset }: CatalogPageProps) {
  const { settings } = useSettings();
  const { slug = "phim-moi-cap-nhat" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [categoryOptions, setCategoryOptions] = useState<TaxonomyOption[]>([]);
  const [countryOptions, setCountryOptions] = useState<TaxonomyOption[]>([]);
  const [mobileSheetState, setMobileSheetState] = useState<MobileFilterSheetState>("closed");
  const [androidVisibleCount, setAndroidVisibleCount] = useState(12);
  const { years: releaseYears } = useReleaseYears();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  const forcedFilters = androidDiscoveryPreset?.forcedFilters;
  const forcedCategory = forcedFilters?.category ? String(forcedFilters.category) : "";
  const forcedCountry = forcedFilters?.country ? String(forcedFilters.country) : "";
  const urlKeyword = searchParams.get("keyword") || "";
  const actor = searchParams.get("actor") || "";
  const page = Math.max(1, Number(searchParams.get("page") || "1"));
  const { session, patchSession, clearUnlocked } = useAndroidDiscoverySession(Boolean(isAndroidCompact), {
    sourceKind: androidDiscoveryPreset?.sourceKind || (forcedFilters?.category ? "category" : forcedFilters?.country ? "country" : "catalog"),
    listType: androidDiscoveryPreset?.listType || (isValidListType(slug) ? slug : "phim-moi-cap-nhat"),
    sortField: (searchParams.get("sort_field") as CatalogSortField | null) || "modified.time",
    sortType: (searchParams.get("sort_type") as CatalogSortType | null) || "desc",
    year: forcedFilters?.year ? String(forcedFilters.year) : searchParams.get("year") || "",
    category: forcedCategory || searchParams.get("category") || "",
    country: forcedCountry || searchParams.get("country") || "",
    language: (searchParams.get("sort_lang") as CatalogLanguage | null) || undefined,
    lockedCategory: forcedCategory,
    lockedCountry: forcedCountry,
    keyword: urlKeyword,
  });
  const listType: CatalogListType = isAndroidCompact ? session.listType : (androidDiscoveryPreset?.listType || (isValidListType(slug) ? slug : "phim-moi-cap-nhat"));
  const sortField = isAndroidCompact ? session.sortField : ((searchParams.get("sort_field") as CatalogSortField | null) || "modified.time");
  const sortType = isAndroidCompact ? session.sortType : ((searchParams.get("sort_type") as CatalogSortType | null) || "desc");
  const year = isAndroidCompact ? session.year : (forcedFilters?.year ? String(forcedFilters.year) : searchParams.get("year") || "");
  const category = isAndroidCompact ? session.category : (forcedFilters?.category || searchParams.get("category") || "");
  const country = isAndroidCompact ? session.country : (forcedFilters?.country || searchParams.get("country") || "");
  const searchKeyword = isAndroidCompact ? session.keyword : urlKeyword;
  const language = isAndroidCompact ? session.language : (forcedFilters?.language || (searchParams.get("sort_lang") as CatalogLanguage | null) || undefined);
  const [searchInput, setSearchInput] = useState(searchKeyword);
  const [searchMode, setSearchMode] = useState<"movie" | "actor">(actor ? "actor" : "movie");

  useEffect(() => {
    setSearchInput(searchKeyword);
  }, [searchKeyword]);

  useEffect(() => {
    setSearchMode(actor ? "actor" : "movie");
  }, [actor]);

  const appliedFilters = useMemo<CatalogBrowseFilters>(
    () => ({
      sortField,
      sortType,
      year,
      category,
      country,
      language,
    }),
    [category, country, language, sortField, sortType, year]
  );
  const browseSourceKey = isAndroidCompact && androidDiscoveryPreset?.sourceKind === "category" && forcedCategory
    ? `category:${forcedCategory}`
    : isAndroidCompact && androidDiscoveryPreset?.sourceKind === "country" && forcedCountry
      ? `country:${forcedCountry}`
      : "catalog";
  // TODO: extract the remaining browse controls from this oversized page.
  const { movies, loading, error, totalPages } = useCatalogMovies({
    keyword: searchKeyword, page, filters: appliedFilters, listType, browseSourceKey, actor,
  });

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
    if (!isAndroidCompact || mobileSheetState === "closed") return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isAndroidCompact, mobileSheetState]);

  useEffect(() => {
    if (!isAndroidCompact) {
      setAndroidVisibleCount(movies.length);
      return;
    }

    setAndroidVisibleCount(Math.min(12, movies.length));
    if (movies.length <= 12) return;

    let cancelled = false;
    const schedule = "requestIdleCallback" in window
      ? (callback: () => void) => {
          const id = (window as Window & { requestIdleCallback: (cb: () => void, options?: { timeout: number }) => number })
            .requestIdleCallback(callback, { timeout: 500 });
          return () => (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id);
        }
      : (callback: () => void) => {
          const id = window.setTimeout(callback, 120);
          return () => window.clearTimeout(id);
        };

    const cancel = schedule(() => {
      if (!cancelled) {
        setAndroidVisibleCount(movies.length);
      }
    });

    return () => {
      cancelled = true;
      cancel();
    };
  }, [isAndroidCompact, movies]);

  const setFilterParams = (patch: Record<string, string>) => {
    if (isAndroidCompact) {
      patchSession({
        year: patch.year !== undefined ? patch.year : year,
        category: patch.category !== undefined ? patch.category : category,
        country: patch.country !== undefined ? patch.country : country,
        language: patch.sort_lang !== undefined ? (patch.sort_lang as CatalogLanguage || undefined) : language,
        sortField: (patch.sort_field as CatalogSortField | undefined) ?? sortField,
        sortType: (patch.sort_type as CatalogSortType | undefined) ?? sortType,
      });
      if (patch.page) {
        const next = new URLSearchParams(searchParams);
        next.set("page", patch.page);
        setSearchParams(next, { replace: true });
      } else {
        const next = new URLSearchParams(searchParams);
        next.set("page", "1");
        setSearchParams(next, { replace: true });
      }
      return;
    }

    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, value]) => {
      if ((key === "category" && forcedFilters?.category) || (key === "country" && forcedFilters?.country) || (key === "year" && forcedFilters?.year)) {
        return;
      }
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
    if (isAndroidCompact) {
      clearUnlocked();
      setSearchInput("");
      const next = new URLSearchParams();
      next.set("page", "1");
      if (forcedFilters?.year) next.set("year", String(forcedFilters.year));
      if (forcedFilters?.category) next.set("category", forcedFilters.category);
      if (forcedFilters?.country) next.set("country", forcedFilters.country);
      setSearchParams(next, { replace: true });
      setMobileSheetState("closed");
      return;
    }

    const next = new URLSearchParams();
    next.set("page", "1");
    next.set("sort_field", "modified.time");
    next.set("sort_type", "desc");
    if (forcedFilters?.year) next.set("year", String(forcedFilters.year));
    if (forcedFilters?.category) next.set("category", forcedFilters.category);
    if (forcedFilters?.country) next.set("country", forcedFilters.country);
    setSearchParams(next, { replace: true });
  };

  const activeFilterCount = [year, category, country, language].filter(Boolean).length;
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
    language ? `Ngôn ngữ: ${language}` : "",
  ].filter(Boolean) as string[];
  const currentYear = new Date().getFullYear();
  const defaultCatalogPreset = useMemo(
    () => ({
      listType: settings.catalog_default_list_type as CatalogListType,
      sortField: settings.catalog_default_sort_field as CatalogSortField,
      sortType: settings.catalog_default_sort_type as CatalogSortType,
      year: "",
      category: settings.catalog_default_category || "",
      country: settings.catalog_default_country || "",
    }),
    [
      settings.catalog_default_category,
      settings.catalog_default_country,
      settings.catalog_default_list_type,
      settings.catalog_default_sort_field,
      settings.catalog_default_sort_type,
    ]
  );
  const buildQuickBrowseHref = (preset: {
    listType: CatalogListType;
    sortField?: CatalogSortField;
    sortType?: CatalogSortType;
    year?: string;
    category?: string;
    country?: string;
  }) => {
    const href = buildCatalogBrowseHref({
      listType: preset.listType,
      sortField: preset.sortField || "modified.time",
      sortType: preset.sortType || "desc",
      country: preset.country || "",
      category: preset.category || "",
    });
    if (!preset.year) return href;
    const [pathname, search = ""] = href.split("?");
    const params = new URLSearchParams(search);
    params.set("year", preset.year);
    return `${pathname}?${params.toString()}`;
  };
  const navigateToQuickBrowse = (href: string) => navigate(href);
  const isQuickBrowsePresetActive = useCallback((preset: {
    listType: CatalogListType;
    sortField?: CatalogSortField;
    sortType?: CatalogSortType;
    year?: string;
    category?: string;
    country?: string;
  }) => (
    listType === preset.listType
    && sortField === (preset.sortField || "modified.time")
    && sortType === (preset.sortType || "desc")
    && year === (preset.year || "")
    && category === (preset.category || "")
    && country === (preset.country || "")
  ), [category, country, listType, sortField, sortType, year]);
  const defaultCountryLabel = countryOptions.find((item) => item.slug === defaultCatalogPreset.country)?.name || "";
  const defaultCategoryLabel = categoryOptions.find((item) => item.slug === defaultCatalogPreset.category)?.name || "";
  const quickBrowseCards = useMemo(() => [
    {
      id: "fresh",
      tone: "fresh",
      preset: defaultCatalogPreset,
      eyebrow: "Đi thẳng",
      stateLabel: "Theo cài đặt",
      title: "Khám phá mặc định của bạn",
      description: "Mở đúng cấu hình đã lưu trong Cài đặt để vào thẳng lối duyệt quen tay, rồi tinh tiếp nếu cần.",
      actionLabel: "Mở lối mặc định",
      summary: [
        LIST_TYPE_LABELS[defaultCatalogPreset.listType],
        defaultCountryLabel || defaultCategoryLabel || getSortLabel(defaultCatalogPreset.sortField, defaultCatalogPreset.sortType),
      ].filter(Boolean),
      href: buildQuickBrowseHref(defaultCatalogPreset),
      active: isQuickBrowsePresetActive(defaultCatalogPreset),
    },
    {
      id: "asia-series",
      tone: "taste",
      preset: { listType: "phim-bo" as CatalogListType, sortField: "modified.time" as CatalogSortField, sortType: "desc" as CatalogSortType, year: "", category: "", country: "trung-quoc" },
      eyebrow: "Theo gu",
      title: "Phim bộ châu Á",
      description: "Vào thẳng luồng phim bộ đang lên tập mới từ Trung Quốc, Hàn Quốc, Nhật Bản và Thái Lan.",
      actionLabel: "Mở phim bộ",
      summary: ["Phim bộ", "Trung Quốc"],
      href: buildQuickBrowseHref({ listType: "phim-bo", country: "trung-quoc" }),
      active: isQuickBrowsePresetActive({ listType: "phim-bo", country: "trung-quoc" }),
    },
    {
      id: "movie-night",
      tone: "night",
      preset: { listType: "phim-le" as CatalogListType, sortField: "modified.time" as CatalogSortField, sortType: "desc" as CatalogSortType, year: "", category: "", country: "" },
      eyebrow: "Xem nhanh",
      title: "Phim lẻ tối nay",
      description: "Chuyển sang danh sách phim lẻ để tìm thứ có thể xem trọn trong một lần.",
      actionLabel: "Duyệt phim lẻ",
      summary: ["Phim lẻ", "Một lần xem"],
      href: buildQuickBrowseHref({ listType: "phim-le" }),
      active: isQuickBrowsePresetActive({ listType: "phim-le" }),
    },
    {
      id: "new-year",
      tone: "year",
      preset: { listType, sortField, sortType, year: String(currentYear), category, country },
      eyebrow: "Theo năm",
      title: `Phim ${currentYear}`,
      description: "Lọc nhanh về năm phát hành mới nhất để tránh mất thời gian cuộn quá sâu.",
      actionLabel: `Xem phim ${currentYear}`,
      summary: [`Năm ${currentYear}`, "Mặc định mới nhất"],
      href: buildQuickBrowseHref({ listType, sortField, sortType, year: String(currentYear), category, country }),
      active: year === String(currentYear),
    },
  ], [
    category,
    country,
    currentYear,
    defaultCategoryLabel,
    defaultCatalogPreset,
    defaultCountryLabel,
    isQuickBrowsePresetActive,
    listType,
    sortField,
    sortType,
    year,
  ]);
  const activeFilterLabels = [
    categoryOptions.find((item) => item.slug === category)?.name,
    countryOptions.find((item) => item.slug === country)?.name,
    year ? `Năm ${year}` : "",
  ].filter(Boolean) as string[];
  const catalogSummary = isAndroidCompact
    ? "Vào thẳng các lối duyệt nhanh theo gu rồi tinh tiếp bằng chip thể loại, quốc gia và năm."
    : "Đi theo nhịp thư viện điện ảnh: chọn một lối vào hợp gu, rồi tinh bằng quốc gia, thể loại và năm phát hành thay vì bắt đầu từ một ô tìm kiếm trống.";
  const quickBrowseSummary = isAndroidCompact
    ? "Chọn một nhánh gần với ý định xem rồi cuộn tiếp trong cùng màn."
    : "Mỗi lối vào là một nhịp xem khác nhau. Đi thẳng bám theo preset bạn đã lưu, còn ba nhánh còn lại giúp mở nhanh đúng tâm trạng xem.";
  const sortLabel = sortField === "modified.time"
    ? "Mới cập nhật"
    : sortField === "_id"
      ? "Mới thêm"
      : sortType === "desc"
        ? "Năm mới nhất"
        : "Năm cũ nhất";
  const isMobileSheetOpen = isAndroidCompact && mobileSheetState !== "closed";
  const closeMobileSheet = () => setMobileSheetState("closed");
  const browseRootHref = useMemo(() => {
    if (androidDiscoveryPreset?.browseRootHref) return androidDiscoveryPreset.browseRootHref;
    const baseHref = buildCatalogBrowseHref({
      listType,
      sortField,
      sortType,
      country,
      category,
    });
    if (!year) return baseHref;
    const [pathname, search = ""] = baseHref.split("?");
    const next = new URLSearchParams(search);
    next.set("year", year);
    return `${pathname}?${next.toString()}`;
  }, [androidDiscoveryPreset, category, country, listType, sortField, sortType, year]);
  const androidTitle = androidDiscoveryPreset?.title || (listType === "phim-moi-cap-nhat" ? "Khám Phá Phim Mới" : LIST_TYPE_LABELS[listType]);
  const androidFastChips = useMemo(() => {
    const listChips: Array<{ key: string; kind: "list"; value: CatalogListType; label: string }> = [
      { key: "phim-moi-cap-nhat", kind: "list", value: "phim-moi-cap-nhat", label: "Mới cập nhật" },
      { key: "phim-bo", kind: "list", value: "phim-bo", label: "Phim bộ" },
      { key: "phim-le", kind: "list", value: "phim-le", label: "Phim lẻ" },
      { key: "hoat-hinh", kind: "list", value: "hoat-hinh", label: "Hoạt hình / 3D" },
    ];
    const categoryChips: Array<{ key: string; kind: "category"; value: string; label: string }> = categoryOptions
      .filter((item) => ["co-trang", "vien-tuong"].includes(item.slug))
      .map((item) => ({ key: `category:${item.slug}`, kind: "category" as const, value: item.slug, label: item.name }));
    return [...listChips, ...categoryChips];
  }, [categoryOptions]);
  const isAndroidChipActive = (chip: (typeof androidFastChips)[number]) => (chip.kind === "list" ? listType === chip.value : category === chip.value);
  const handleAndroidChipClick = (chip: (typeof androidFastChips)[number]) => {
    if (chip.kind === "list") {
      if (listType === chip.value) return;
      patchSession({ listType: chip.value });
      navigate(`/danh-sach/${chip.value}`);
      const next = new URLSearchParams(searchParams);
      next.set("page", "1");
      setSearchParams(next, { replace: true });
      return;
    }
    if (category === chip.value) return;
    setFilterParams({ category: chip.value });
  };
  const isForcedCategory = Boolean(forcedCategory);
  const isForcedCountry = Boolean(forcedCountry);
  const canChangeListType = !(isAndroidCompact && (isForcedCategory || isForcedCountry));
  useAndroidBackHandler(Boolean(isAndroidCompact), () =>
    navigateBackWithFallback(navigate, browseRootHref, {
      currentHref: getLocationHref(location),
      returnUnhandledWhenFallbackMatchesCurrent: true,
    })
  );

  return (
    <section className={`mx-auto w-full max-w-7xl ${isAndroidCompact ? "cp-android-discovery-page px-3 py-3" : "px-4 py-6 sm:px-8"}`}>
      {!isAndroidCompact && (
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
                {appliedBadges.slice(0, 2).map((item) => (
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
                      {(() => {
                        const posterCandidates = getMoviePosterCandidates(spotlightMovie);
                        const poster = posterCandidates[0] || "";
                        return poster ? (
                          <img
                            src={poster}
                            alt={spotlightTitle}
                            className="h-full w-full object-cover"
                            loading="eager"
                            data-poster-index="0"
                            onError={(event) => handleMoviePosterError(event, posterCandidates)}
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center bg-white/[0.04] text-[10px] text-slate-500">Không có ảnh</div>
                        );
                      })()}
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
                    <div className="cp-home-favorite-hero__backdrop" style={{ backgroundImage: `url(${getMoviePosterCandidates(spotlightMovie)[0] || ""})` }} aria-hidden="true" />
                    <div className="cp-home-favorite-hero__poster">
                      {(() => {
                        const posterCandidates = getMoviePosterCandidates(spotlightMovie);
                        const poster = posterCandidates[0] || "";
                        return poster ? (
                          <img
                            src={poster}
                            alt={spotlightTitle}
                            loading="eager"
                            data-poster-index="0"
                            onError={(event) => handleMoviePosterError(event, posterCandidates)}
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center bg-white/[0.04] text-xs text-slate-500">Không có ảnh</div>
                        );
                      })()}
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
      )}

      {!isAndroidCompact && (
      <div className="cp-detail-section cp-reveal mb-4 p-4 sm:p-5" style={{ animationDelay: "20ms" }}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="cp-eyebrow">Duyệt nhanh</p>
            <h2 className="mt-1 text-lg font-semibold text-white">Lối vào theo nhu cầu xem</h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-300">{quickBrowseSummary}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/cai-dat?tab=browse&section=catalog-defaults" className="cp-btn cp-btn-ghost text-sm">
              Chỉnh lối duyệt
            </Link>
            <Link to="/tim-kiem" className="text-sm font-medium text-slate-300 transition hover:text-white">
              Biết tên phim rồi
            </Link>
          </div>
        </div>
        <div className="cp-catalog-quick-grid mt-4">
          {quickBrowseCards.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateToQuickBrowse(item.href)}
              className={`cp-catalog-quick-card cp-catalog-quick-card--${item.tone} text-left ${item.active ? "cp-catalog-quick-card--active" : ""}`}
            >
              <div className="cp-catalog-quick-card__topline">
                <span className="cp-catalog-quick-card__eyebrow">{item.eyebrow}</span>
                <span className={`cp-catalog-quick-card__state ${item.active ? "cp-catalog-quick-card__state--active" : ""}`}>
                  {item.active ? "Đang mở" : item.stateLabel || "Preset"}
                </span>
              </div>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
              <div className="cp-catalog-quick-card__chips">
                {item.summary.map((chip, index) => (
                  <span key={`${item.id}-${index}`} className="cp-catalog-quick-card__chip">{chip}</span>
                ))}
              </div>
              <div className="cp-catalog-quick-card__footer">
                <span className="cp-catalog-quick-card__cta">{item.actionLabel}</span>
                <span className="cp-catalog-quick-card__arrow" aria-hidden="true">→</span>
              </div>
            </button>
          ))}
        </div>
      </div>
      )}

      {!isAndroidCompact && (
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
      )}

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
                {releaseYears.map((yearOption) => (
                  <option key={yearOption} value={String(yearOption)}>
                    {yearOption}
                  </option>
                ))}
              </select>

              <select
                value={language || ""}
                onChange={(event) => setFilterParams({ sort_lang: event.target.value })}
                className="cp-select"
                aria-label="Lọc theo ngôn ngữ"
              >
                <option value="">Mọi ngôn ngữ</option>
                <option value="vietsub">Vietsub</option>
                <option value="thuyet-minh">Thuyết minh</option>
                <option value="long-tieng">Lồng tiếng</option>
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
<AndroidDiscoveryShell
                title={androidTitle}
                searchValue={searchInput}
                searchPlaceholder={searchMode === "actor" ? "Tên diễn viên..." : "Tên Việt hoặc tên gốc..."}
                onSearchChange={setSearchInput}
                modeSwitch={(
                  <div className="cp-android-mode-switch" role="group" aria-label="Tìm kiếm theo" style={{ "--cp-android-mode-index": searchMode === "actor" ? 1 : 0 } as CSSProperties}>
                    <span className="cp-android-mode-switch__indicator" aria-hidden="true" />
                    <button type="button" aria-pressed={searchMode === "movie"} onClick={() => setSearchMode("movie")}>
                      <svg className="cp-android-mode-switch__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
                        <path d="M8 5v14" />
                        <path d="M16 5v14" />
                      </svg>
                      Phim
                    </button>
                    <button type="button" aria-pressed={searchMode === "actor"} onClick={() => setSearchMode("actor")}>
                      <svg className="cp-android-mode-switch__icon" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="9" cy="8" r="3" />
                        <path d="M3 20a6 6 0 0 1 12 0" />
                        <circle cx="17" cy="9" r="2.2" />
                        <path d="M16.5 20a4.8 4.8 0 0 1 4.5-4.8" />
                      </svg>
                      Diễn viên
                    </button>
                  </div>
                )}
                chips={(
                  <div className="cp-android-discover-chips__row" role="group" aria-label="Lối duyệt nhanh">
                    {androidFastChips.map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        aria-pressed={isAndroidChipActive(chip)}
                        onClick={() => handleAndroidChipClick(chip)}
                        className={`cp-android-discover-chip ${isAndroidChipActive(chip) ? "is-active" : ""}`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}
                onSearchSubmit={(event) => {
                  event.preventDefault();
                  const next = searchInput.trim();
                  if (!next) return;
                  patchSession({
                    keyword: next,
                    year: forcedFilters?.year ? String(forcedFilters.year) : "",
                    category: forcedCategory,
                    country: forcedCountry,
                    language: forcedFilters?.language,
                  });
                  const params = new URLSearchParams(searchParams);
                  ["actor", "year", "category", "country", "sort_lang"].forEach((key) => params.delete(key));
                  if (forcedFilters?.year) params.set("year", String(forcedFilters.year));
                  if (forcedCategory) params.set("category", forcedCategory);
                  if (forcedCountry) params.set("country", forcedCountry);
                  if (forcedFilters?.language) params.set("sort_lang", forcedFilters.language);
                  params.set("keyword", next);
                  if (searchMode === "actor") params.set("actor", next);
                  else params.delete("actor");
                  params.set("page", "1");
                  setSearchParams(params, { replace: true });
                }}
              />
            </>
          )}

          {isAndroidCompact ? (
            <AndroidBrowseControlCard
              listTypeLabel={LIST_TYPE_LABELS[listType]}
              movieCount={movies.length}
              page={page}
              totalPages={totalPages}
              activeFilterCount={activeFilterCount}
              onOpenFilters={() => setMobileSheetState("filters")}
              onPreviousPage={() => setFilterParams({ page: String(Math.max(1, page - 1)) })}
              onNextPage={() => setFilterParams({ page: String(page + 1) })}
            />
          ) : (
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
          )}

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
            <div className={isAndroidCompact ? "cp-android-discovery-gallery" : "cp-catalog-gallery"}>
              {!isAndroidCompact && (
                <div className="cp-catalog-gallery__head">
                  <>
                    <div>
                      <p className="cp-eyebrow">Danh sách đang hiển thị</p>
                      <h2 className="mt-1 text-xl font-semibold text-white">Kho phim của lượt duyệt này</h2>
                    </div>
                    <div className="cp-catalog-gallery__meta">
                      <span>{movies.length} phim</span>
                      <span>{LIST_TYPE_LABELS[listType]}</span>
                    </div>
                  </>
                </div>
              )}
              {isAndroidCompact ? (
                <div className="cp-android-discovery-poster-grid">
                  {movies.slice(0, androidVisibleCount).map((movie) => (
                    <AndroidCatalogMoviePoster key={`${movie.slug}-${movie._id ?? ""}`} movie={movie} />
                  ))}
                </div>
              ) : (
                <div className="cp-catalog-gallery__poster-grid">
                  {movies.slice(0, 12).map((movie) => {
                    const title = decodeUnicode(movie.name || movie.origin_name || movie.slug);
                    const origin = decodeUnicode(movie.origin_name || movie.original_name || "");
                    const episode = movie.current_episode || movie.episode_current || "";
                    const posterCandidates = getMoviePosterCandidates(movie);
                    const poster = posterCandidates[0] || "";

                    return (
                      <Link
                        key={`${movie.slug}-${movie._id ?? ""}`}
                        to={`/phim/${movie.slug}`}
                        className="cp-catalog-film group"
                      >
                        <div className="cp-catalog-film__poster-wrap">
                          {poster ? (
                            <img
                              src={poster}
                              alt={title}
                              className="cp-catalog-film__poster"
                              loading="eager"
                              decoding="async"
                              data-poster-index="0"
                              onError={(event) => handleMoviePosterError(event, posterCandidates)}
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center bg-white/[0.04] text-xs text-slate-500">Không có ảnh</div>
                          )}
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

          {isAndroidCompact && !loading && !error && movies.length > 0 && (
            <div className="cp-android-load-more">
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setFilterParams({ page: String(page + 1) })}
                className="cp-android-load-more__action"
              >
                <span className="cp-android-load-more__icon" aria-hidden="true">⟳</span>
                Tải thêm phim tiếp theo
              </button>
              <div className="cp-android-bottom-pager">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setFilterParams({ page: String(Math.max(1, page - 1)) })}
                  className="cp-btn cp-btn-ghost"
                >
                  Trang trước
                </button>
                <span className="cp-android-bottom-pager__current">Trang {page} / {totalPages}</span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setFilterParams({ page: String(page + 1) })}
                  className="cp-btn cp-btn-primary"
                >
                  Trang sau
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {isMobileSheetOpen && (
        <AndroidBottomSheet
          eyebrow="Android browse"
          title={mobileSheetState === "type" ? "Chọn luồng duyệt" : mobileSheetState === "sort" ? "Sắp xếp danh sách" : "Bộ lọc lượt duyệt"}
          ariaLabel="Bộ điều khiển duyệt phim"
          onClose={closeMobileSheet}
        >
            {mobileSheetState === "type" && canChangeListType && (
              <div className="space-y-2">
                {LIST_TYPE_OPTIONS.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      patchSession({ listType: value });
                      navigate(`/danh-sach/${value}`);
                      const next = new URLSearchParams(searchParams);
                      next.set("page", "1");
                      setSearchParams(next, { replace: true });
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
              <div className="cp-android-filter-panel">
                {canChangeListType && (
                  <section className="cp-android-filter-group" aria-label="Loại phim">
                    <h3>Loại phim</h3>
                    <div className="cp-android-filter-option-grid">
                      {LIST_TYPE_OPTIONS.map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => {
                            patchSession({ listType: value });
                            navigate(`/danh-sach/${value}`);
                            const next = new URLSearchParams(searchParams);
                            next.set("page", "1");
                            setSearchParams(next, { replace: true });
                          }}
                          className={`cp-android-filter-option ${listType === value ? "is-active" : ""}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                <section className="cp-android-filter-group" aria-label="Sắp xếp">
                  <h3>Sắp xếp</h3>
                  <div className="cp-android-filter-option-grid">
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
                          }}
                          className={`cp-android-filter-option ${active ? "is-active" : ""}`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="cp-android-filter-group">
                  <h3>Năm</h3>
                  <select
                    value={year}
                    onChange={(event) => setFilterParams({ year: event.target.value })}
                    className="cp-select"
                    aria-label="Lọc theo năm phát hành"
                  >
                    <option value="">Tất cả năm</option>
                    {releaseYears.map((yearOption) => (
                      <option key={yearOption} value={String(yearOption)}>
                        {yearOption}
                      </option>
                    ))}
                  </select>
                </section>

                <section className="cp-android-filter-group">
                  <h3>Ngôn ngữ</h3>
                  <select
                    value={language || ""}
                    onChange={(event) => setFilterParams({ sort_lang: event.target.value })}
                    className="cp-select"
                    aria-label="Lọc theo ngôn ngữ"
                  >
                    <option value="">Mọi ngôn ngữ</option>
                    <option value="vietsub">Vietsub</option>
                    <option value="thuyet-minh">Thuyết minh</option>
                    <option value="long-tieng">Lồng tiếng</option>
                  </select>
                </section>

                <section className="cp-android-filter-group">
                  <h3>Thể loại</h3>
                  <select
                    value={category}
                    onChange={(event) => setFilterParams({ category: event.target.value })}
                    className="cp-select"
                    aria-label="Lọc theo thể loại"
                    disabled={isForcedCategory}
                  >
                    <option value="">Tất cả thể loại</option>
                    {categoryOptions.map((item) => (
                      <option key={item.slug} value={item.slug}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </section>

                <section className="cp-android-filter-group">
                  <h3>Quốc gia</h3>
                  <select
                    value={country}
                    onChange={(event) => setFilterParams({ country: event.target.value })}
                    className="cp-select"
                    aria-label="Lọc theo quốc gia"
                    disabled={isForcedCountry}
                  >
                    <option value="">Tất cả quốc gia</option>
                    {countryOptions.map((item) => (
                      <option key={item.slug} value={item.slug}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </section>

                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={clearFilters} className="cp-btn cp-btn-ghost flex-1 justify-center">
                    Xóa lọc
                  </button>
                  <button type="button" onClick={closeMobileSheet} className="cp-btn cp-btn-primary flex-1 justify-center">
                    Xong
                  </button>
                </div>
              </div>
            )}
        </AndroidBottomSheet>
      )}
    </section>
  );
}
