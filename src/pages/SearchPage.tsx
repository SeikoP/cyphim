import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode, getPosterUrl, getTaxonomyOptions, searchMovies, type TaxonomyOption } from "../services/api";
import { formatEpisodeLabel } from "../services/text";
import type { Movie } from "../types/movie";

// ─── Helpers phân loại ────────────────────────────────────────────────────────

function detectMovieType(movie: Movie): "phim-le" | "phim-bo" | "hoat-hinh" {
  const cats = (movie.category || []).map((c) => c.slug);
  if (cats.includes("hoat-hinh")) return "hoat-hinh";
  const eps = movie.total_episodes ?? 0;
  const cur = movie.current_episode || movie.episode_current || "";
  if (eps === 1 || cur.toLowerCase().includes("full")) return "phim-le";
  if (eps > 1) return "phim-bo";
  // fallback: dùng thời lượng tập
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

const SEARCH_SUGGESTIONS = ["One Piece", "Detective Conan", "Breaking Bad", "Anime", "Hàn Quốc"];

function getMovieDisplayYear(movie: Movie): string {
  const candidates = [movie.year, movie.time, movie.name, movie.origin_name, movie.original_name];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const year = String(candidate).match(/\b(19|20)\d{2}\b/)?.[0];
    if (year) return year;
  }
  return "";
}

// ─── Component ─────────────────────────────────────────────────────────────────

export function SearchPage() {
  const [params] = useSearchParams();
  const keyword = params.get("keyword") || "";
  const actorKeyword = params.get("actor") || "";
  const [inputKeyword, setInputKeyword] = useState(keyword);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<TaxonomyOption[]>([{ name: "Hành Động", slug: "hanh-dong" }]);
  const [countryOptions, setCountryOptions] = useState<TaxonomyOption[]>([{ name: "Việt Nam", slug: "viet-nam" }]);
  const [selectedCategory, setSelectedCategory] = useState("hanh-dong");
  const [selectedCountry, setSelectedCountry] = useState("viet-nam");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const navigate = useNavigate();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  // Bộ lọc
  const [activeType, setActiveType] = useState<FilterType>("tat-ca");
  const [filterLang, setFilterLang] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [filterYearFrom, setFilterYearFrom] = useState("");
  const [filterYearTo, setFilterYearTo] = useState("");
  const [filterCountry, setFilterCountry] = useState("");
  const [filterActor, setFilterActor] = useState(actorKeyword);
  const [filterTmdbScore, setFilterTmdbScore] = useState("");
  const [filterImdbScore, setFilterImdbScore] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("lien-quan");

  useEffect(() => {
    setInputKeyword(keyword);
    // Reset filter khi keyword thay đổi
    setActiveType("tat-ca");
    setFilterLang("");
    setFilterYear("");
    setFilterYearFrom("");
    setFilterYearTo("");
    setFilterCountry("");
    setFilterActor(actorKeyword);
    setFilterTmdbScore("");
    setFilterImdbScore("");
    setSortBy("lien-quan");
  }, [keyword, actorKeyword]);

  useEffect(() => {
    let cancelled = false;
    const effectiveKeyword = keyword.trim() || actorKeyword.trim();

    async function load() {
      if (!effectiveKeyword) { setMovies([]); return; }
      setLoading(true);
      try {
        const items = await searchMovies(effectiveKeyword);
        if (!cancelled) setMovies(items);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [keyword, actorKeyword]);

  useEffect(() => {
    let cancelled = false;

    async function loadTaxonomy() {
      try {
        const { categories, countries } = await getTaxonomyOptions();
        if (cancelled) return;

        if (categories.length > 0) {
          setCategoryOptions(categories);
          setSelectedCategory((prev) => (categories.some((item) => item.slug === prev) ? prev : categories[0].slug));
        }

        if (countries.length > 0) {
          setCountryOptions(countries);
          setSelectedCountry((prev) => (countries.some((item) => item.slug === prev) ? prev : countries[0].slug));
        }
      } catch {
        // Giữ fallback local nếu lấy taxonomy thất bại.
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
    navigate(`/tim-kiem?keyword=${encodeURIComponent(next)}`);
  };

  // ─── Tập hợp các giá trị bộ lọc có trong kết quả ────────────────────────────
  const availableLangs = useMemo(() => {
    const set = new Set<string>();
    movies.forEach((m) => { const v = decodeUnicode(m.lang || "").trim(); if (v) set.add(v); });
    return Array.from(set).sort();
  }, [movies]);

  const availableYears = useMemo(() => {
    const set = new Set<number>();
    movies.forEach((m) => { if (m.year) set.add(m.year); });
    return Array.from(set).sort((a, b) => b - a);
  }, [movies]);

  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    movies.forEach((m) => (m.country || []).forEach((c) => { if (c.name) set.add(c.name); }));
    return Array.from(set).sort();
  }, [movies]);

  const getPeopleTags = (movie: Movie): string[] => {
    const actorValues = Array.isArray(movie.actor) ? movie.actor : [];
    const castValues = Array.isArray(movie.casts)
      ? movie.casts
      : movie.casts
        ? [movie.casts]
        : [];

    return Array.from(new Set([...actorValues, ...castValues]
      .map((name) => decodeUnicode(name || "").trim())
      .filter(Boolean)));
  };

  const availableActors = useMemo(() => {
    const set = new Set<string>();
    movies.forEach((movie) => {
      getPeopleTags(movie).forEach((name) => set.add(name));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [movies]);

  // ─── Đếm số lượng mỗi loại ────────────────────────────────────────────────────
  const typeCounts = useMemo(() => {
    const counts: Record<FilterType, number> = { "tat-ca": movies.length, "phim-le": 0, "phim-bo": 0, "hoat-hinh": 0 };
    movies.forEach((m) => { counts[detectMovieType(m)] += 1; });
    return counts;
  }, [movies]);

  // ─── Lọc + sắp xếp ────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let result = movies;

    if (activeType !== "tat-ca") result = result.filter((m) => detectMovieType(m) === activeType);
    if (filterLang) result = result.filter((m) => decodeUnicode(m.lang || "").trim() === filterLang);

    // Lọc theo năm cụ thể hoặc khoảng năm
    if (filterYear) {
      result = result.filter((m) => String(m.year) === filterYear);
    } else if (filterYearFrom || filterYearTo) {
      const from = filterYearFrom ? parseInt(filterYearFrom) : 0;
      const to = filterYearTo ? parseInt(filterYearTo) : 9999;
      result = result.filter((m) => {
        const year = m.year ?? 0;
        return year >= from && year <= to;
      });
    }

    if (filterCountry) result = result.filter((m) => (m.country || []).some((c) => c.name === filterCountry));
    if (filterActor) {
      const actorNeedle = filterActor.toLocaleLowerCase("vi");
      result = result.filter((movie) => {
        const peopleTags = getPeopleTags(movie).map((item) => item.toLocaleLowerCase("vi"));
        if (peopleTags.length > 0) {
          return peopleTags.some((name) => name.includes(actorNeedle));
        }
        const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || "").toLocaleLowerCase("vi");
        return title.includes(actorNeedle);
      });
    }

    if (filterTmdbScore) {
      const minTmdb = Number(filterTmdbScore);
      result = result.filter((m) => typeof m.tmdb?.vote_average === "number" && m.tmdb.vote_average >= minTmdb);
    }

    if (filterImdbScore) {
      const minImdb = Number(filterImdbScore);
      result = result.filter((m) => typeof m.imdb?.vote_average === "number" && m.imdb.vote_average >= minImdb);
    }

    if (sortBy === "moi-nhat") result = [...result].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    else if (sortBy === "ten-az") result = [...result].sort((a, b) => (a.name || "").localeCompare(b.name || "", "vi"));

    return result;
  }, [movies, activeType, filterLang, filterYear, filterYearFrom, filterYearTo, filterCountry, filterActor, filterTmdbScore, filterImdbScore, sortBy]);

  const hasExtraFilter = filterLang || filterYear || filterYearFrom || filterYearTo || filterCountry || filterActor || filterTmdbScore || filterImdbScore;
  const searchIntent = keyword.trim() || actorKeyword.trim();
  const resultLabel = searchIntent ? `"${searchIntent}"` : "không có từ khóa";
  const activeFilterBadges = [
    activeType !== "tat-ca" ? TYPE_TABS.find((item) => item.key === activeType)?.label : "",
    filterLang ? `Ngôn ngữ: ${filterLang}` : "",
    filterCountry ? `Quốc gia: ${filterCountry}` : "",
    filterActor ? `Diễn viên: ${filterActor}` : "",
    filterYear ? `Năm: ${filterYear}` : "",
    !filterYear && filterYearFrom ? `Từ ${filterYearFrom}` : "",
    !filterYear && filterYearTo ? `Đến ${filterYearTo}` : "",
    filterTmdbScore ? `TMDB >= ${Number(filterTmdbScore).toFixed(1)}` : "",
    filterImdbScore ? `IMDb >= ${Number(filterImdbScore).toFixed(1)}` : "",
  ].filter(Boolean) as string[];

  const clearExtraFilters = () => {
    setFilterLang("");
    setFilterYear("");
    setFilterYearFrom("");
    setFilterYearTo("");
    setFilterCountry("");
    setFilterActor("");
    setFilterTmdbScore("");
    setFilterImdbScore("");
  };

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-search-hero cp-reveal">
        <div className="cp-search-hero__backdrop" aria-hidden="true" />
        <div className="cp-search-hero__content">
          <div>
            <p className="cp-eyebrow">Kho tìm kiếm điện ảnh</p>
            <h1 className="cp-title-page mt-2">Tìm kiếm phim</h1>
            <p className="cp-search-hero__summary">
              Tìm theo tên Việt, tên gốc, diễn viên hoặc đạo diễn. Kết quả được gom lại để bạn lọc nhanh theo loại phim, năm và điểm số.
            </p>
          </div>

          <form onSubmit={onSubmit} className="cp-search-command">
            <div className="cp-search-command__input-wrap">
              <span className="cp-search-command__icon">⌕</span>
              <input
                value={inputKeyword}
                onChange={(e) => setInputKeyword(e.target.value)}
                placeholder="Tên Việt, tên gốc, diễn viên, đạo diễn..."
                className="cp-input cp-search-command__input"
                aria-label="Từ khóa tìm kiếm"
              />
            </div>
            <button type="submit" aria-label="Tìm kiếm" className="cp-btn cp-btn-primary px-5 shrink-0">
              Tìm phim
            </button>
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
              <span>Quốc gia</span>
              <strong>{availableCountries.length || 0}</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-3 lg:hidden">
        <button
          type="button"
          onClick={() => setShowAdvancedFilters((prev) => !prev)}
          aria-expanded={showAdvancedFilters}
          className="cp-btn cp-btn-secondary w-full"
        >
          {showAdvancedFilters ? "Ẩn bộ lọc nâng cao" : "Mở bộ lọc nâng cao"}
        </button>
      </div>

      {loading && <LoadingSkeleton rows={5} className="mb-4" />}

      {!loading && searchIntent && movies.length > 0 && (
        <div className={`grid gap-4 ${isAndroidCompact ? "lg:grid-cols-1" : "lg:grid-cols-[280px_1fr] lg:items-start"}`}>
          <aside className={`${showAdvancedFilters ? "space-y-4" : "hidden"} lg:sticky lg:top-24 lg:block lg:space-y-4`}>
            <div className="cp-search-sidebar cp-reveal p-3" style={{ animationDelay: "45ms" }}>
              <p className="cp-search-sidebar__label">Đi nhanh</p>
              <div className="mt-3 grid gap-3">
                <div className="cp-search-jump-row">
                  <span className="cp-chip">Thể loại</span>
                  <div className="min-w-0 flex-1">
                    <select
                      value={selectedCategory}
                      onChange={(event) => setSelectedCategory(event.target.value)}
                      className="cp-select"
                    >
                      {categoryOptions.map((item) => (
                        <option key={item.slug} value={item.slug}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/the-loai/${selectedCategory}`)}
                    className="cp-btn cp-btn-ghost"
                  >
                    Đi
                  </button>
                </div>

                <div className="cp-search-jump-row">
                  <span className="cp-chip">Quốc gia</span>
                  <div className="min-w-0 flex-1">
                    <select
                      value={selectedCountry}
                      onChange={(event) => setSelectedCountry(event.target.value)}
                      className="cp-select"
                    >
                      {countryOptions.map((item) => (
                        <option key={item.slug} value={item.slug}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/quoc-gia/${selectedCountry}`)}
                    className="cp-btn cp-btn-ghost"
                  >
                    Đi
                  </button>
                </div>
              </div>
            </div>

            <div className={`cp-search-sidebar cp-reveal p-3 ${showAdvancedFilters ? "" : "hidden lg:block"}`} style={{ animationDelay: "85ms" }}>
              <div className="flex items-center justify-between gap-2">
                <p className="cp-search-sidebar__label">Lọc nâng cao</p>
                {hasExtraFilter && (
                  <button
                    type="button"
                    onClick={clearExtraFilters}
                    className="text-xs font-semibold text-slate-400 transition hover:text-white"
                  >
                    Xóa lọc
                  </button>
                )}
              </div>
              <div className="mt-3 space-y-2.5">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  className="cp-select"
                  aria-label="Sắp xếp kết quả"
                >
                  <option value="lien-quan">Liên quan nhất</option>
                  <option value="moi-nhat">Mới nhất</option>
                  <option value="ten-az">Tên A→Z</option>
                </select>

                {availableLangs.length > 1 && (
                  <select
                    value={filterLang}
                    onChange={(e) => setFilterLang(e.target.value)}
                    className="cp-select"
                    aria-label="Lọc theo ngôn ngữ"
                  >
                    <option value="">Tất cả ngôn ngữ</option>
                    {availableLangs.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                )}

                {availableCountries.length > 1 && (
                  <select
                    value={filterCountry}
                    onChange={(e) => setFilterCountry(e.target.value)}
                    className="cp-select"
                    aria-label="Lọc theo quốc gia"
                  >
                    <option value="">Tất cả quốc gia</option>
                    {availableCountries.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                )}

                {(availableActors.length > 0 || filterActor) && (
                  <select
                    value={filterActor}
                    onChange={(e) => setFilterActor(e.target.value)}
                    className="cp-select"
                    aria-label="Lọc theo diễn viên"
                  >
                    <option value="">Tất cả diễn viên</option>
                    {availableActors.map((actor) => <option key={actor} value={actor}>{actor}</option>)}
                  </select>
                )}

                <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-500">Điểm số</p>
                  <div className="space-y-2">
                    <select
                      value={filterTmdbScore}
                      onChange={(e) => setFilterTmdbScore(e.target.value)}
                      className="cp-select"
                      aria-label="Lọc theo điểm TMDB"
                    >
                      <option value="">TMDB bất kỳ</option>
                      <option value="6">TMDB từ 6.0</option>
                      <option value="7">TMDB từ 7.0</option>
                      <option value="8">TMDB từ 8.0</option>
                      <option value="9">TMDB từ 9.0</option>
                    </select>

                    <select
                      value={filterImdbScore}
                      onChange={(e) => setFilterImdbScore(e.target.value)}
                      className="cp-select"
                      aria-label="Lọc theo điểm IMDb"
                    >
                      <option value="">IMDb bất kỳ</option>
                      <option value="6">IMDb từ 6.0</option>
                      <option value="7">IMDb từ 7.0</option>
                      <option value="8">IMDb từ 8.0</option>
                      <option value="9">IMDb từ 9.0</option>
                    </select>
                  </div>
                </div>

                {availableYears.length > 1 && (
                  <>
                    <select
                      value={filterYear}
                      onChange={(e) => {
                        setFilterYear(e.target.value);
                        if (e.target.value) {
                          setFilterYearFrom("");
                          setFilterYearTo("");
                        }
                      }}
                      className="cp-select"
                      aria-label="Lọc theo năm"
                    >
                      <option value="">Tất cả năm</option>
                      {availableYears.map((y) => <option key={y} value={String(y)}>{y}</option>)}
                    </select>

                    {!filterYear && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          placeholder="Từ năm"
                          value={filterYearFrom}
                          onChange={(e) => setFilterYearFrom(e.target.value)}
                          className="cp-input text-sm"
                          aria-label="Từ năm"
                          min="1900"
                          max="2100"
                        />
                        <input
                          type="number"
                          placeholder="Đến năm"
                          value={filterYearTo}
                          onChange={(e) => setFilterYearTo(e.target.value)}
                          className="cp-input text-sm"
                          aria-label="Đến năm"
                          min="1900"
                          max="2100"
                        />
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </aside>

          <div>
            <div className="cp-search-results-head cp-reveal" style={{ animationDelay: "105ms" }}>
              <div>
                <p className="cp-eyebrow">Kết quả hiện tại</p>
                <h2 className="mt-2 text-xl font-semibold text-white">
                  {filtered.length} mục cho {resultLabel}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  {filtered.length !== movies.length ? `${movies.length} kết quả gốc, đã tinh gọn theo bộ lọc đang bật.` : "Danh sách đang ở trạng thái mặc định, ưu tiên độ liên quan."}
                </p>
              </div>
              <div className="cp-search-results-meta">
                <span>{availableLangs.length || 0} ngôn ngữ</span>
                <span>{availableYears.length || 0} năm phát hành</span>
              </div>
            </div>

            {activeFilterBadges.length > 0 && (
              <div className="cp-search-active-filters">
                {activeFilterBadges.map((item) => (
                  <span key={item} className="cp-chip">{item}</span>
                ))}
              </div>
            )}

            <div
              className="mb-4 mt-4 flex flex-wrap gap-2"
              role="tablist"
              aria-label="Lọc theo loại phim"
            >
              {TYPE_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeType === tab.key}
                  onClick={() => setActiveType(tab.key)}
                  className={`cp-btn transition ${activeType === tab.key
                    ? "cp-btn-primary"
                    : "bg-white/[0.06] text-slate-100 hover:bg-white/10"
                    }`}
                >
                  {tab.label}
                  <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeType === tab.key ? "bg-white/20" : "bg-white/10 text-slate-400"}`}>
                    {typeCounts[tab.key]}
                  </span>
                </button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <div className="cp-search-empty px-4 py-5 text-sm text-slate-300">
                Không có phim nào khớp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className={`grid gap-3 ${isAndroidCompact ? "sm:grid-cols-1" : "sm:grid-cols-2 2xl:grid-cols-3"}`}>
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
                      onClick={() => navigate(`/phim/${movie.slug}`)}
                      className={`cp-search-card group text-left transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e50914] ${isAndroidCompact ? "p-2.5" : "p-3"}`}
                    >
                      <div className={`relative shrink-0 ${isAndroidCompact ? "h-24 w-[4.2rem]" : "h-28 w-20"}`}>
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
                          <p className={`font-semibold text-white transition group-hover:text-[#ff5a5a] ${isAndroidCompact ? "line-clamp-2 text-[0.84rem]" : "line-clamp-2 text-sm"}`}>{title}</p>
                          <span className="cp-search-card__cta">Mở</span>
                        </div>
                        {!isAndroidCompact && origin && <p className="mt-0.5 truncate text-xs text-slate-400">{origin}</p>}
                        {episode && <p className={`text-slate-400 ${isAndroidCompact ? "mt-0.5 text-[11px]" : "mt-1 text-xs"}`}>{episode}</p>}
                        <div className="mt-2 flex flex-wrap gap-1">
                          {displayYear && (
                            <span className="cp-chip">{displayYear}</span>
                          )}
                          {!isAndroidCompact && movie.quality && (
                            <span className="cp-chip">{decodeUnicode(movie.quality)}</span>
                          )}
                          {!isAndroidCompact && movie.lang && (
                            <span className="cp-chip">{decodeUnicode(movie.lang)}</span>
                          )}
                          {!isAndroidCompact && (movie.country || []).slice(0, 1).map((c) => (
                            <span key={c.slug} className="cp-chip">{c.name}</span>
                          ))}
                          {typeof movie.tmdb?.vote_average === "number" && (
                            <span className="cp-chip">TMDB {movie.tmdb.vote_average.toFixed(1)}</span>
                          )}
                          {typeof movie.imdb?.vote_average === "number" && (
                            <span className="cp-chip">IMDb {movie.imdb.vote_average.toFixed(1)}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {!loading && keyword.trim() && movies.length === 0 && (
        <div className="cp-search-empty px-4 py-5 text-sm text-slate-300">
          <p className="mb-3">
            Không tìm thấy phim nào cho <span className="font-semibold text-white">"{keyword}"</span>.
          </p>
          <div className="space-y-2 text-xs">
            <p className="font-semibold text-white">💡 Gợi ý tìm kiếm:</p>
            <ul className="list-disc list-inside space-y-1 text-slate-400">
              <li>Thử rút gọn từ khóa (VD: "Anh Hùng Yếu Ớt" → "Anh Hùng" hoặc "Yếu Ớt")</li>
              <li>Dùng tên tiếng Anh (VD: "One Punch Man")</li>
              <li>Thử bỏ dấu (VD: "anh hung yeu ot")</li>
              <li>Tìm theo tên diễn viên hoặc đạo diễn</li>
              <li>Kiểm tra chính tả</li>
            </ul>
          </div>
        </div>
      )}

      {!keyword.trim() && (
        <div className="cp-search-empty px-4 py-8 text-center text-slate-400">
          <p className="text-4xl mb-3">⌕</p>
          <p className="text-sm">Nhập tên phim, tên gốc, diễn viên hoặc đạo diễn để tìm kiếm.</p>
        </div>
      )}
    </section>
  );
}
