import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { searchMovies, decodeUnicode, getPosterUrl, getTaxonomyOptions, type TaxonomyOption } from "../services/api";
import type { Movie } from "../types/movie";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useAuth } from "../contexts/AuthContext";

export function Header() {
  const { user, signOut } = useAuth();
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState<Movie[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [categoryOptions, setCategoryOptions] = useState<TaxonomyOption[]>([{ name: "Hành Động", slug: "hanh-dong" }]);
  const [countryOptions, setCountryOptions] = useState<TaxonomyOption[]>([{ name: "Việt Nam", slug: "viet-nam" }]);
  const [selectedCategory, setSelectedCategory] = useState("hanh-dong");
  const [selectedCountry, setSelectedCountry] = useState("viet-nam");
  const [showSuggest, setShowSuggest] = useState(false);
  const debouncedKeyword = useDebouncedValue(keyword, 500);
  const searchRegionRef = useRef<HTMLFormElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const isHomePage = location.pathname === "/";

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

  useEffect(() => {
    let isCancelled = false;

    async function runSearch() {
      const trimmed = debouncedKeyword.trim();
      if (!trimmed) {
        setResults([]);
        return;
      }

      setIsLoading(true);
      try {
        const items = await searchMovies(trimmed);
        if (!isCancelled) {
          setResults(items.slice(0, 8));
        }
      } catch {
        if (!isCancelled) {
          setResults([]);
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    runSearch();
    return () => {
      isCancelled = true;
    };
  }, [debouncedKeyword]);

  useEffect(() => {
    const onGlobalClick = (event: MouseEvent) => {
      if (!searchRegionRef.current) return;
      if (searchRegionRef.current.contains(event.target as Node)) return;
      setShowSuggest(false);
    };

    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setShowSuggest(false);
      }
    };

    document.addEventListener("mousedown", onGlobalClick);
    document.addEventListener("keydown", onEscape);

    return () => {
      document.removeEventListener("mousedown", onGlobalClick);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);

  const navClassName = ({ isActive }: { isActive: boolean }) =>
    `cp-btn border ${
      isActive
        ? "border-[#ff6a6a66] bg-[linear-gradient(135deg,#b90d16,#e50914_52%,#ff5252)] text-white"
        : "border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
    }`;

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = keyword.trim();
    if (!trimmed) return;
    navigate(`/tim-kiem?keyword=${encodeURIComponent(trimmed)}`);
    setShowSuggest(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0c1321dd] backdrop-blur-xl">
      <div className="mx-auto w-full max-w-7xl px-4 py-3 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link to="/" className="text-2xl font-extrabold uppercase tracking-[0.15em] text-[#ff5a5a]">
              CyPhim
            </Link>
            <span className="cp-kbd-chip">
              Bản desktop
            </span>
          </div>

          <nav className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-100">
            <NavLink to="/" end className={navClassName}>
              Trang chủ
            </NavLink>
            <NavLink to="/lich-su" className={navClassName}>
              Lịch sử xem
            </NavLink>
            <NavLink to="/tim-kiem" className={navClassName}>
              Tìm kiếm
            </NavLink>
            <NavLink to="/xep-hang" className={navClassName}>
              Xếp hạng
            </NavLink>
          </nav>

          {user ? (
            <div className="flex items-center gap-2">
              <span className="hidden max-w-[170px] truncate text-xs text-slate-300 md:block">{user.email}</span>
              <button
                type="button"
                onClick={() => signOut()}
                className="cp-btn cp-btn-ghost"
              >
                Đăng xuất
              </button>
            </div>
          ) : (
            <Link to="/auth" className="cp-btn cp-btn-primary">
              Đăng nhập
            </Link>
          )}
        </div>

        {isHomePage && (
          <div className="cp-panel mt-3 grid gap-2 p-3 lg:grid-cols-[1fr_auto_auto] lg:items-center">
            <form onSubmit={onSubmit} className="relative" ref={searchRegionRef}>
              <input
                value={keyword}
                onChange={(e: ChangeEvent<HTMLInputElement>) => setKeyword(e.target.value)}
                onFocus={() => setShowSuggest(true)}
                className="cp-input"
                placeholder="Tìm theo tên phim, tên gốc, diễn viên..."
                aria-label="Ô tìm kiếm phim"
                aria-expanded={showSuggest}
                aria-controls="goi-y-tim-kiem"
              />

              {keyword && (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setKeyword("");
                    setResults([]);
                    setShowSuggest(false);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs text-slate-300 transition hover:bg-white/10"
                >
                  Xóa
                </button>
              )}

              {showSuggest && (keyword.trim() || isLoading) && (
                <div
                  id="goi-y-tim-kiem"
                  role="listbox"
                  className="absolute left-0 right-0 z-50 mt-2 max-h-[50vh] overflow-y-auto rounded-xl border border-white/15 bg-[#101826] shadow-2xl sm:max-h-[65vh]"
                >
                  {isLoading && <p className="px-4 py-3 text-sm text-slate-300">Đang tìm...</p>}
                  {!isLoading && results.length === 0 && <p className="px-4 py-3 text-sm text-slate-400">Không có kết quả phù hợp</p>}
                  {!isLoading &&
                    results.map((movie) => (
                      <button
                        key={movie.slug}
                        type="button"
                        role="option"
                        onClick={() => {
                          navigate(`/phim/${movie.slug}`);
                          setShowSuggest(false);
                        }}
                        className="block w-full border-t border-white/10 px-4 py-3 text-left transition hover:bg-white/10"
                      >
                        <div className="flex items-start gap-3">
                          <img
                            src={getPosterUrl(movie)}
                            alt={decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug)}
                            className="h-16 w-11 shrink-0 rounded-md object-cover"
                            loading="lazy"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-100">
                              {decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug)}
                            </p>
                            <p className="mt-1 text-xs text-slate-300">
                              {decodeUnicode(movie.origin_name || movie.original_name || "Không rõ tên gốc")}
                            </p>
                            <p className="mt-1 text-xs text-slate-400">
                              {decodeUnicode(movie.current_episode || movie.episode_current || "Đang cập nhật")}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  {!isLoading && results.length > 0 && (
                    <button
                      type="button"
                      aria-label={`Xem tất cả kết quả tìm kiếm cho ${keyword.trim()}`}
                      onClick={() => {
                        const trimmed = keyword.trim();
                        if (!trimmed) return;
                        navigate(`/tim-kiem?keyword=${encodeURIComponent(trimmed)}`);
                        setShowSuggest(false);
                      }}
                      className="block w-full border-t border-white/10 px-4 py-3 text-left text-sm font-semibold text-[#ff7a59] hover:bg-white/10"
                    >
                      Xem tất cả kết quả cho "{keyword.trim()}"
                    </button>
                  )}
                </div>
              )}
            </form>

            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2">
              <span className="text-xs font-medium text-slate-300">Thể loại</span>
              <select
                value={selectedCategory}
                onChange={(event) => setSelectedCategory(event.target.value)}
                className="min-w-24 rounded-lg border border-white/15 bg-[#0f1726] px-2 py-2 text-xs text-white"
              >
                {categoryOptions.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => navigate(`/the-loai/${selectedCategory}`)}
                className="cp-btn cp-btn-ghost"
              >
                Lọc
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2">
              <span className="text-xs font-medium text-slate-300">Quốc gia</span>
              <select
                value={selectedCountry}
                onChange={(event) => setSelectedCountry(event.target.value)}
                className="min-w-24 rounded-lg border border-white/15 bg-[#0f1726] px-2 py-2 text-xs text-white"
              >
                {countryOptions.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => navigate(`/quoc-gia/${selectedCountry}`)}
                className="cp-btn cp-btn-ghost"
              >
                Lọc
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
