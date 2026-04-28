import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AndroidDiscoveryShell } from "../components/AndroidDiscoveryShell";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { navigateBackWithFallback, useAndroidBackHandler } from "../lib/android-navigation";
import { useAndroidDiscoverySession } from "../lib/android-discovery-session";
import type { MobileFilterSheetState } from "../lib/app-chrome";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { getTmdbPosterUrl, getTmdbTitle, getTmdbTrending, TMDB_REGIONS, TMDB_YEARS, type TmdbMediaType, type TmdbMovie } from "../services/api";
import { normalizeDescription } from "../services/text";
import { translateToVietnamese } from "../services/translation";

type Tab = { label: string; mediaType: TmdbMediaType };

const TABS: Tab[] = [
  { label: "Tất cả", mediaType: "all" },
  { label: "Phim lẻ", mediaType: "movie" },
  { label: "Series / TV", mediaType: "tv" },
];

const CACHE_PREFIX = "tmdb_ranking_v3_";
const CACHE_TTL = 30 * 60 * 1000;

function cacheKey(mediaType: TmdbMediaType, region: string) {
  return CACHE_PREFIX + mediaType + "_" + (region || "global");
}

function loadCache(mediaType: TmdbMediaType, region: string): TmdbMovie[] | null {
  try {
    const raw = localStorage.getItem(cacheKey(mediaType, region));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt: number; items: TmdbMovie[] };
    if (Date.now() - parsed.updatedAt > CACHE_TTL) return null;
    return parsed.items;
  } catch { return null; }
}

function saveCache(mediaType: TmdbMediaType, region: string, items: TmdbMovie[]) {
  try {
    localStorage.setItem(cacheKey(mediaType, region), JSON.stringify({ updatedAt: Date.now(), items }));
  } catch { /* bỏ qua */ }
}

export function RankingPage() {
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const [desktopActiveTab, setDesktopActiveTab] = useState<TmdbMediaType>("all");
  const [desktopRegion, setDesktopRegion] = useState("");
  const [desktopYear, setDesktopYear] = useState(0);
  const [mobileSheetState, setMobileSheetState] = useState<MobileFilterSheetState>("closed");
  const [moviesByType, setMoviesByType] = useState<Record<TmdbMediaType, TmdbMovie[]>>({ all: [], movie: [], tv: [] });
  const [loadingTypes, setLoadingTypes] = useState<Set<TmdbMediaType>>(new Set<TmdbMediaType>(["all", "movie", "tv"]));
  const [error, setError] = useState<string | null>(null);
  const [translatedOverviews, setTranslatedOverviews] = useState<Record<number, string>>({});
  const navigate = useNavigate();
  const { session, patchSession } = useAndroidDiscoverySession(Boolean(isAndroidCompact), {
    sourceKind: "ranking",
    rankingMediaType: "all",
    rankingRegion: "",
    rankingYear: 0,
  });
  const searchKeyword = session.keyword;
  const activeTab = isAndroidCompact ? session.rankingMediaType : desktopActiveTab;
  const region = isAndroidCompact ? session.rankingRegion : desktopRegion;
  const year = isAndroidCompact ? session.rankingYear : desktopYear;

  useAndroidBackHandler(Boolean(isAndroidCompact), () => navigateBackWithFallback(navigate, "/xep-hang"));

  useEffect(() => {
    let cancelled = false;
    setLoadingTypes(new Set<TmdbMediaType>(["all", "movie", "tv"]));
    setMoviesByType({ all: [], movie: [], tv: [] });
    setError(null);

    async function loadTab(mediaType: TmdbMediaType) {
      const cacheKeyStr = `${mediaType}_${region}_${year}`;
      const cached = loadCache(mediaType, cacheKeyStr);
      if (cached) {
        if (!cancelled) {
          setMoviesByType((prev) => ({ ...prev, [mediaType]: cached }));
          setLoadingTypes((prev) => { const next = new Set(prev); next.delete(mediaType); return next; });
        }
        return;
      }

      try {
        const items = await getTmdbTrending(mediaType, "week", region, year);
        if (!cancelled) {
          saveCache(mediaType, cacheKeyStr, items);
          setMoviesByType((prev) => ({ ...prev, [mediaType]: items }));
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Không tải được dữ liệu");
      } finally {
        if (!cancelled) setLoadingTypes((prev) => { const next = new Set(prev); next.delete(mediaType); return next; });
      }
    }

    const types: TmdbMediaType[] = ["all", "movie", "tv"];
    types.forEach((t) => loadTab(t));

    return () => { cancelled = true; };
  }, [region, year]);

  function handleSearch(movie: TmdbMovie) {
    navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`);
  }

  const isLoading = loadingTypes.has(activeTab);
  const movies = moviesByType[activeTab];
  const isMobileSheetOpen = isAndroidCompact && mobileSheetState !== "closed";
  const closeMobileSheet = () => setMobileSheetState("closed");
  const activeTabLabel = TABS.find((item) => item.mediaType === activeTab)?.label || "Tất cả";
  const activeRegionLabel = TMDB_REGIONS.find((item) => item.code === region)?.label || "Toàn cầu";
  const rankingSessionChips = [
    activeTabLabel,
    activeRegionLabel,
    year ? `Năm ${year}` : "Tất cả năm",
  ];

  useEffect(() => {
    let cancelled = false;
    const candidates = movies.slice(0, 12).filter((movie) => movie.overview?.trim());
    if (candidates.length === 0) return;

    Promise.all(
      candidates.map(async (movie) => {
        const translated = await translateToVietnamese(normalizeDescription(movie.overview));
        return [movie.id, translated] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        setTranslatedOverviews((prev) => {
          const next = { ...prev };
          entries.forEach(([id, text]) => {
            if (text) {
              next[id] = text;
            }
          });
          return next;
        });
      })
      .catch(() => {
        // Bỏ qua lỗi dịch để không chặn bảng xếp hạng.
      });

    return () => {
      cancelled = true;
    };
  }, [movies]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
      {isAndroidCompact && (
        <AndroidDiscoveryShell
          title="Khám phá xu hướng"
          summary="Xu hướng TMDB cũng nhập vào cùng shell Android, để bạn tìm theo tên rồi quay lại dòng phim đang nóng mà không đổi ngữ cảnh."
          heroPosterUrl={movies[0]?.poster_path ? getTmdbPosterUrl(movies[0].poster_path, "w300") : ""}
          heroMeta={rankingSessionChips}
          searchValue={searchKeyword}
          onSearchChange={(value) => patchSession({ keyword: value })}
          onSearchSubmit={(event) => {
            event.preventDefault();
            const next = searchKeyword.trim();
            if (!next) return;
            patchSession({ keyword: next });
            navigate(`/tim-kiem?keyword=${encodeURIComponent(next)}`);
          }}
          suggestions={[
            { label: "Top tuần này", onClick: () => patchSession({ rankingRegion: "", rankingYear: 0, rankingMediaType: "all" }) },
            { label: "Hàn Quốc", onClick: () => patchSession({ rankingRegion: "KR" }) },
            { label: "Nhật Bản", onClick: () => patchSession({ rankingRegion: "JP" }) },
            { label: "Phim lẻ", onClick: () => patchSession({ rankingMediaType: "movie" }) },
          ]}
          controls={(
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setMobileSheetState("type")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                Loại: {activeTabLabel}
              </button>
              <button type="button" onClick={() => setMobileSheetState("filters")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                {region || year ? "Lọc (1+)" : "Lọc"}
              </button>
              <button type="button" onClick={() => setMobileSheetState("sort")} className="cp-btn cp-btn-ghost min-h-11 flex-1 justify-center text-sm">
                Xu hướng
              </button>
            </div>
          )}
          sessionTitle="Bảng xu hướng đang mở"
          sessionSummary="Cùng một shell khám phá, nhưng nguồn phim ở đây đến từ TMDB và bấm vào poster sẽ chuyển sang tìm trong thư viện app."
          sessionChips={rankingSessionChips}
          activeFilters={(region || year) ? (
            <div className="flex flex-wrap gap-2">
              {region && (
                <button type="button" onClick={() => patchSession({ rankingRegion: "" })} className="cp-chip cp-chip-active">
                  {activeRegionLabel} ×
                </button>
              )}
              {year > 0 && (
                <button type="button" onClick={() => patchSession({ rankingYear: 0 })} className="cp-chip cp-chip-active">
                  Năm {year} ×
                </button>
              )}
            </div>
          ) : null}
        >
          <div />
        </AndroidDiscoveryShell>
      )}

      {!isAndroidCompact && (
        <div className="cp-reveal mb-12 sm:mb-14">
          <p className="cp-eyebrow mb-2">Xu hướng tuần này</p>
          <h1 className="cp-title-page">Phim đang hot</h1>
          <p className="cp-subtitle mt-1">Dữ liệu từ TMDB · Nhấp vào poster để tìm trong ứng dụng.</p>
        </div>
      )}

      <div className={`cp-reveal cp-panel ${isAndroidCompact ? "mb-5" : "mb-8"} p-4`} style={{ animationDelay: "40ms" }}>
        {/* Tabs loại phim */}
        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Lọc theo loại phim">
          {TABS.map((tab) => (
            <button
              key={tab.mediaType}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.mediaType}
              onClick={() => isAndroidCompact ? patchSession({ rankingMediaType: tab.mediaType }) : setDesktopActiveTab(tab.mediaType)}
              className={`cp-btn transition ${activeTab === tab.mediaType
                ? "cp-btn-primary"
                : "cp-btn-ghost"
                }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Bộ lọc quốc gia */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Quốc gia:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo quốc gia">
            {TMDB_REGIONS.map((r) => (
              <button
                key={r.code}
                type="button"
                onClick={() => isAndroidCompact ? patchSession({ rankingRegion: r.code }) : setDesktopRegion(r.code)}
                aria-pressed={region === r.code}
                className={`cp-chip cursor-pointer transition ${region === r.code
                  ? "border-[rgba(229,9,20,0.6)] bg-[rgba(229,9,20,0.22)] text-white"
                  : "hover:border-white/25 hover:text-white"
                  }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bộ lọc năm */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Năm:</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo năm">
            <button
              type="button"
              onClick={() => isAndroidCompact ? patchSession({ rankingYear: 0 }) : setDesktopYear(0)}
              aria-pressed={year === 0}
              className={`cp-chip cursor-pointer transition ${year === 0
                ? "border-[rgba(229,9,20,0.6)] bg-[rgba(229,9,20,0.22)] text-white"
                : "hover:border-white/25 hover:text-white"
                }`}
            >
              Tất cả
            </button>
            {TMDB_YEARS.slice(0, 8).map((y) => (
              <button
                key={y}
                type="button"
                onClick={() => isAndroidCompact ? patchSession({ rankingYear: y }) : setDesktopYear(y)}
                aria-pressed={year === y}
                className={`cp-chip cursor-pointer transition ${year === y
                  ? "border-[rgba(229,9,20,0.6)] bg-[rgba(229,9,20,0.22)] text-white"
                  : "hover:border-white/25 hover:text-white"
                  }`}
              >
                {y}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <p className="cp-error mb-6 cp-reveal" style={{ animationDelay: "70ms" }}>{error}</p>
      )}

      {isLoading ? (
        <LoadingSkeleton rows={5} className="mb-3" />
      ) : (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
          {movies.map((movie, index) => {
            const title = getTmdbTitle(movie);
            const releaseYear = (movie.release_date || movie.first_air_date || "").slice(0, 4);
            return (
              <button
                key={movie.id}
                type="button"
                onClick={() => handleSearch(movie)}
                className="cp-reveal group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cinema-accent rounded-xl"
                style={{ animationDelay: `${60 + index * 30}ms` }}
                aria-label={`Tìm phim ${title}`}
              >
                {/* Poster */}
                <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-[var(--cp-layer-2)]">
                  {movie.poster_path ? (
                    <img
                      src={getTmdbPosterUrl(movie.poster_path, "w300")}
                      alt={title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="h-full w-full" />
                  )}
                  {/* Hover overlay */}
                    <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/20 to-transparent p-2.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                      <p className="text-[10px] font-bold text-yellow-400">★ {movie.vote_average.toFixed(1)}</p>
                      {movie.overview && (
                      <p className="mt-1 line-clamp-3 text-[9px] leading-snug text-slate-200">{translatedOverviews[movie.id] || normalizeDescription(movie.overview)}</p>
                    )}
                    <span className="mt-2 block rounded-lg bg-cinema-accent py-1 text-center text-[9px] font-bold uppercase tracking-wide text-white">
                      Tìm kiếm
                    </span>
                  </div>
                </div>

                {/* Title + meta */}
                <div className="mt-2 px-0.5">
                  <p className="line-clamp-2 text-[0.75rem] font-semibold leading-snug text-white transition group-hover:text-cinema-accentSoft">
                    {title}
                  </p>
                  <p className="mt-0.5 text-[0.68rem] text-slate-500">
                    {movie.media_type === "movie" ? "Phim lẻ" : "Series"}
                    {releaseYear && ` · ${releaseYear}`}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {isMobileSheetOpen && (
        <div className="cp-android-sheet-backdrop" role="presentation" onClick={closeMobileSheet}>
          <div className="cp-android-sheet" role="dialog" aria-modal="true" aria-label="Bộ điều khiển xu hướng" onClick={(event) => event.stopPropagation()}>
            <div className="cp-android-sheet__grip" aria-hidden="true" />
            <div className="cp-android-sheet__head">
              <div>
                <p className="cp-eyebrow">Android discovery</p>
                <h2 className="cp-android-sheet__title">
                  {mobileSheetState === "type" ? "Loại xu hướng" : mobileSheetState === "filters" ? "Lọc xu hướng" : "Nguồn dữ liệu"}
                </h2>
              </div>
              <button type="button" onClick={closeMobileSheet} className="cp-notification-close" aria-label="Đóng bộ điều khiển xu hướng">
                ×
              </button>
            </div>

            {mobileSheetState === "type" && (
              <div className="space-y-2">
                {TABS.map((tab) => (
                  <button
                    key={tab.mediaType}
                    type="button"
                    onClick={() => {
                      patchSession({ rankingMediaType: tab.mediaType });
                      closeMobileSheet();
                    }}
                    className={`cp-android-sheet-option ${activeTab === tab.mediaType ? "is-active" : ""}`}
                  >
                    <span>{tab.label}</span>
                    <span>{activeTab === tab.mediaType ? "Đang dùng" : "Chọn"}</span>
                  </button>
                ))}
              </div>
            )}

            {mobileSheetState === "filters" && (
              <div className="space-y-3">
                <select value={region} onChange={(event) => patchSession({ rankingRegion: event.target.value })} className="cp-select" aria-label="Lọc xu hướng theo quốc gia">
                  {TMDB_REGIONS.map((item) => (
                    <option key={item.code} value={item.code}>{item.label}</option>
                  ))}
                </select>
                <select value={year ? String(year) : ""} onChange={(event) => patchSession({ rankingYear: Number(event.target.value) || 0 })} className="cp-select" aria-label="Lọc xu hướng theo năm">
                  <option value="">Tất cả năm</option>
                  {TMDB_YEARS.slice(0, 12).map((item) => (
                    <option key={item} value={String(item)}>{item}</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <button type="button" onClick={() => patchSession({ rankingRegion: "", rankingYear: 0 })} className="cp-btn cp-btn-ghost flex-1 justify-center">
                    Xóa lọc
                  </button>
                  <button type="button" onClick={closeMobileSheet} className="cp-btn cp-btn-primary flex-1 justify-center">
                    Xong
                  </button>
                </div>
              </div>
            )}

            {mobileSheetState === "sort" && (
              <div className="space-y-2">
                <button type="button" onClick={closeMobileSheet} className="cp-android-sheet-option is-active">
                  <span>TMDB trending tuần này</span>
                  <span>Đang dùng</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
