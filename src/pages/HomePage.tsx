import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useSettings } from "../contexts/SettingsContext";
import { HOME_QUICK_LINKS, HOME_REGION_BUTTON_CLASS, HOME_TRENDING_PREVIEW_LIMIT, UI_CLASSNAMES } from "../lib/ui-config";
import { createAndroidNavigationOrigin, getLocationHref } from "../lib/android-navigation";
import { buildResumePlayerLink } from "./player-route";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { readRuntimeCache, writeRuntimeCache } from "../runtime/cache/runtime-cache";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import {
  decodeUnicode,
  getMovieGallery,
  getPosterUrl,
  getTmdbPosterUrl,
  getTmdbTitle,
  getTmdbTrending,
  getMovieDetail,
  type MovieGallery,
  TMDB_REGIONS,
  type TmdbMovie,
} from "../services/api";
import { cloudRemoveFavorite, cloudUpsertFavorite } from "../services/cloud";
import { syncCloudLibraryWhenStale } from "../services/cloud-sync-scheduler";
import { getContinueProgressPercent, getContinueResumeTime, isContinueCompleted } from "../services/continue-progress";
import { getFavorites, getLatestContinueWatchingByMovie, onLibraryUpdated, setFavorites as setStoredFavorites, toggleFavorite, type ContinueWatchingItem } from "../services/library";
import { buildCatalogBrowseHref, getHomePreviewLimit, pickHomeSpotlightSource } from "../services/personalization";
import { formatEpisodeLabel } from "../services/text";
import { getPersonalSchedule, type PersonalScheduleEntry } from "../services/personal-schedule";
import { PersonalScheduleSection } from "../components/PersonalScheduleSection";
import type { Movie } from "../types/movie";

type TrendingType = "tv" | "movie";

const TRENDING_CACHE_PREFIX = "home_trending_v2";
const TRENDING_CACHE_TTL = 30 * 60 * 1000;
const SEARCH_SHORTCUTS = HOME_QUICK_LINKS.slice(0, 3);

const QUICK_REGIONS = TMDB_REGIONS.filter((region) => ["", "VN", "US", "KR", "CN", "JP"].includes(region.code));

function readTrendingCache(key: string): TmdbMovie[] | null {
  return readRuntimeCache<TmdbMovie[]>(`${TRENDING_CACHE_PREFIX}_${key}`, TRENDING_CACHE_TTL);
}

function writeTrendingCache(key: string, items: TmdbMovie[]) {
  writeRuntimeCache(`${TRENDING_CACHE_PREFIX}_${key}`, items);
}

function extractMovieYear(movie: Movie): string {
  const looseMovie = movie as Movie & {
    release_date?: unknown;
    first_air_date?: unknown;
    created?: { time?: unknown };
    modified?: { time?: unknown };
  };
  const candidates = [
    movie.year,
    movie.time,
    looseMovie.release_date,
    looseMovie.first_air_date,
    looseMovie.modified?.time,
    looseMovie.created?.time,
    movie.name,
    movie.origin_name,
    movie.original_name,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const year = String(candidate).match(/\b(19|20)\d{2}\b/)?.[0];
    if (year) return year;
  }

  return "";
}

function getMovieDisplayYear(movie: Movie): string {
  return extractMovieYear(movie) || "Đang cập nhật năm";
}

function getTrendingThumbnailUrl(movie: TmdbMovie): string {
  if (movie.poster_path) return getTmdbPosterUrl(movie.poster_path, "w300");
  return movie.backdrop_path ? `https://image.tmdb.org/t/p/w300${movie.backdrop_path}` : "";
}

export function HomePage() {
  useEpisodeTrackerSnapshot();
  const runtimeStatus = useRuntimeStatus();
  const { settings } = useSettings();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const homePreviewLimit = useMemo(() => getHomePreviewLimit(Boolean(isAndroidCompact), settings.home_preview_density), [isAndroidCompact, settings.home_preview_density]);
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
  const [favorites, setFavorites] = useState<Movie[]>([]);
  const [continueItems, setContinueItems] = useState<ContinueWatchingItem[]>([]);
  const [scheduleFavorites, setScheduleFavorites] = useState<Movie[]>([]);
  const [scheduleContinueItems, setScheduleContinueItems] = useState<ContinueWatchingItem[]>([]);
  const [scheduleEntries, setScheduleEntries] = useState<PersonalScheduleEntry[]>([]);
  const [isScheduleLoading, setIsScheduleLoading] = useState(false);
  const [scheduleError, setScheduleError] = useState("");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [trendingType, setTrendingType] = useState<TrendingType>("tv");
  const [region, setRegion] = useState("");
  const [trending, setTrending] = useState<TmdbMovie[]>([]);
  const [isTrendingLoading, setIsTrendingLoading] = useState(false);
  const [trendingError, setTrendingError] = useState("");
  const [trendingSpotlightGallery, setTrendingSpotlightGallery] = useState<MovieGallery | null>(null);
  const [secondarySectionsReady, setSecondarySectionsReady] = useState(!isAndroidCompact);
  const [nowMs] = useState(() => Date.now());
  const favoriteHydrationRef = useRef(new Set<string>());
  const navigate = useNavigate();
  const location = useLocation();
  const androidOrigin = useMemo(
    () => createAndroidNavigationOrigin("home", getLocationHref(location)),
    [location]
  );

  const loadLibrary = useCallback(() => {
    const nextFavorites = getFavorites();
    const nextContinueItems = getLatestContinueWatchingByMovie();
    setFavorites(nextFavorites.slice(0, homePreviewLimit));
    setContinueItems(nextContinueItems.slice(0, homePreviewLimit));
    setScheduleFavorites(nextFavorites);
    setScheduleContinueItems(nextContinueItems);
  }, [homePreviewLimit]);

  const handleFavoriteToggle = useCallback((movie: Movie) => {
    const next = toggleFavorite(movie);
    if (next) {
      cloudUpsertFavorite(movie).catch(() => {
        // Không chặn UX nếu cloud thêm tạm thời lỗi.
      });
      loadLibrary();
      return;
    }

    if (!next) {
      cloudRemoveFavorite(movie.slug).catch(() => {
        // Không chặn UX nếu cloud xóa tạm thời lỗi.
      });
    }
    loadLibrary();
  }, [loadLibrary]);

  const loadTrending = async (nextType: TrendingType, nextRegion: string) => {
    setIsTrendingLoading(true);
    setTrendingError("");

    const cacheKey = `${nextType}_${nextRegion || "global"}`;
    const cached = readTrendingCache(cacheKey);
    if (cached) {
      setTrending(cached);
      setIsTrendingLoading(false);
    }

    try {
      const items = await getTmdbTrending(nextType, "week", nextRegion);
      const normalized = items.slice(0, HOME_TRENDING_PREVIEW_LIMIT);
      setTrending(normalized);
      writeTrendingCache(cacheKey, normalized);
    } catch (error) {
      if (!cached) {
        setTrending([]);
      }
      setTrendingError(error instanceof Error ? error.message : "Không thể tải danh sách phim xu hướng");
    } finally {
      setIsTrendingLoading(false);
    }
  };

  useEffect(() => {
    loadLibrary();
    syncCloudLibraryWhenStale({ includeUserSettings: false }).then(loadLibrary).catch(() => {
      // Không chặn trang chủ nếu cloud sync nền lỗi tạm thời.
    });
    return onLibraryUpdated(loadLibrary);
  }, [loadLibrary]);

  useEffect(() => {
    const syncOnReturn = () => {
      syncCloudLibraryWhenStale({ includeUserSettings: false }).then(loadLibrary).catch(loadLibrary);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncOnReturn();
      }
    };

    window.addEventListener("focus", syncOnReturn);
    window.addEventListener("pageshow", syncOnReturn);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", syncOnReturn);
      window.removeEventListener("pageshow", syncOnReturn);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [loadLibrary]);

  useEffect(() => {
    const missingMetadata = favorites
      .filter((movie) => movie.slug && (!extractMovieYear(movie) || !movie.tmdb?.id))
      .filter((movie) => !favoriteHydrationRef.current.has(movie.slug))
      .slice(0, 6);

    if (missingMetadata.length === 0) return;

    let cancelled = false;
    missingMetadata.forEach((movie) => favoriteHydrationRef.current.add(movie.slug));

    Promise.allSettled(missingMetadata.map((movie) => getMovieDetail(movie.slug))).then((results) => {
      if (cancelled) return;

      const detailBySlug = new Map<string, Movie>();
      results.forEach((result) => {
        if (result.status === "fulfilled" && result.value.movie?.slug) {
          detailBySlug.set(result.value.movie.slug, result.value.movie);
        }
      });

      if (detailBySlug.size === 0) return;

      const nextFavorites = getFavorites().map((movie) => {
        const hydrated = detailBySlug.get(movie.slug);
        if (!hydrated) return movie;
        return {
          ...movie,
          ...hydrated,
          poster_url: movie.poster_url || hydrated.poster_url,
          thumb_url: movie.thumb_url || hydrated.thumb_url,
        };
      });

      setStoredFavorites(nextFavorites);
      setFavorites(nextFavorites.slice(0, homePreviewLimit));
      detailBySlug.forEach((hydratedMovie) => {
        void cloudUpsertFavorite(hydratedMovie).catch(() => {
          // Không chặn UX nếu cloud enrich tạm thời lỗi.
        });
      });
    });

    return () => {
      cancelled = true;
    };
  }, [favorites, homePreviewLimit]);

  useEffect(() => {
    if (!isAndroidCompact) {
      setSecondarySectionsReady(true);
      return;
    }

    const timer = window.setTimeout(() => {
      setSecondarySectionsReady(true);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [isAndroidCompact]);

  useEffect(() => {
    if (!secondarySectionsReady) return;
    loadTrending(trendingType, region).catch(() => {
      // Không chặn render nếu lỗi promise ngoài ý muốn
    });
  }, [secondarySectionsReady, trendingType, region]);

  useEffect(() => {
    if (!runtimeStatus?.config.tmdbEnabled) return;

    let cancelled = false;
    setIsScheduleLoading(true);
    setScheduleError("");
    getPersonalSchedule(scheduleFavorites, scheduleContinueItems)
      .then((entries) => {
        if (!cancelled) setScheduleEntries(entries);
      })
      .catch((error) => {
        if (!cancelled) setScheduleError(error instanceof Error ? error.message : "Không thể tải lịch chiếu.");
      })
      .finally(() => {
        if (!cancelled) setIsScheduleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [runtimeStatus?.config.tmdbEnabled, scheduleContinueItems, scheduleFavorites]);

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = searchKeyword.trim();
    if (!trimmed) return;
    navigate(`/tim-kiem?keyword=${encodeURIComponent(trimmed)}`);
  };

  const regionButtonClass = (value: string) =>
    `rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${region === value
      ? HOME_REGION_BUTTON_CLASS.active
      : HOME_REGION_BUTTON_CLASS.idle
    }`;

  const getContinuePoster = (item: ContinueWatchingItem): string => {
    if (item.posterUrl) return item.posterUrl;
    const fallbackMovie = getFavorites().find((movie) => movie.slug === item.movieSlug);
    return fallbackMovie ? getPosterUrl(fallbackMovie) : "";
  };

  const formatUpdatedTime = (updatedAt: number): string => {
    const elapsedMs = nowMs - updatedAt;
    const elapsedMinutes = Math.max(1, Math.floor(elapsedMs / (1000 * 60)));
    if (elapsedMinutes < 60) return `${elapsedMinutes} phút trước`;
    const elapsedHours = Math.floor(elapsedMinutes / 60);
    if (elapsedHours < 24) return `${elapsedHours} giờ trước`;
    const elapsedDays = Math.floor(elapsedHours / 24);
    return `${elapsedDays} ngày trước`;
  };

  const formatTime = (seconds: number): string => {
    const safe = Math.max(0, Math.floor(seconds));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const trendingRows = useMemo(
    () => trending.slice(0, isAndroidCompact ? 6 : HOME_TRENDING_PREVIEW_LIMIT),
    [isAndroidCompact, trending]
  );
  const preferredHomeSpotlight = pickHomeSpotlightSource(settings.home_spotlight_source, continueItems.length, favorites.length);
  const heroContinueSpotlight = preferredHomeSpotlight === "continue" ? continueItems[0] ?? null : null;
  const isHeroContinueCompleted = heroContinueSpotlight ? isContinueCompleted(heroContinueSpotlight) : false;
  const heroMovieSpotlight = preferredHomeSpotlight === "favorites" ? favorites[0] ?? null : null;
  const favoriteSpotlight = favorites[0] ?? null;
  const favoriteSecondary = favorites.slice(1);
  const favoriteSecondaryPreview = isAndroidCompact ? favoriteSecondary : favoriteSecondary.slice(0, 4);
  const hiddenFavoriteCount = Math.max(0, favoriteSecondary.length - favoriteSecondaryPreview.length);
  const heroPosterWall = useMemo(() => {
    const pool = [
      ...continueItems.map((item) => ({
        key: `continue-${item.movieSlug}-${item.episodeName}`,
        title: item.movieName,
        image: getContinuePoster(item),
      })),
      ...favorites.map((movie) => ({
        key: `favorite-${movie.slug}`,
        title: decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug),
        image: getPosterUrl(movie),
      })),
      ...trendingRows.map((movie) => ({
        key: `trending-${movie.id}`,
        title: getTmdbTitle(movie),
        image: getTrendingThumbnailUrl(movie),
      })),
    ];

    return pool.filter((entry) => entry.image).slice(0, 4);
  }, [continueItems, favorites, trendingRows]);
  const trendingSpotlight = trendingRows[0] ?? null;
  const trendingSecondary = trendingRows.slice(1, 7);
  const trendingSpotlightBackgroundUrl = trendingSpotlightGallery?.backdrops[0]?.url
    || trendingSpotlightGallery?.heroImage?.url
    || (trendingSpotlight?.backdrop_path ? `https://image.tmdb.org/t/p/w780${trendingSpotlight.backdrop_path}` : "")
    || (trendingSpotlight?.poster_path ? getTmdbPosterUrl(trendingSpotlight.poster_path, "w500") : "");
  const trendingSpotlightPosterUrl = (() => {
    const backgroundUrl = trendingSpotlightBackgroundUrl;
    const distinctPoster = trendingSpotlightGallery?.posters.find((image) => image.url && image.url !== backgroundUrl)?.url;
    return distinctPoster
      || trendingSpotlightGallery?.posters[0]?.url
      || (trendingSpotlight?.poster_path ? getTmdbPosterUrl(trendingSpotlight.poster_path, "w500") : "");
  })();
  useEffect(() => {
    if (!trendingSpotlight || isAndroidCompact) {
      setTrendingSpotlightGallery(null);
      return;
    }

    let cancelled = false;
    const movieLike: Movie = {
      slug: `tmdb-${trendingSpotlight.media_type}-${trendingSpotlight.id}`,
      name: getTmdbTitle(trendingSpotlight),
      origin_name: trendingSpotlight.original_name || trendingSpotlight.original_title || "",
      poster_url: getTmdbPosterUrl(trendingSpotlight.poster_path, "w500"),
      thumb_url: trendingSpotlight.backdrop_path ? `https://image.tmdb.org/t/p/w780${trendingSpotlight.backdrop_path}` : "",
      year: Number((trendingSpotlight.release_date || trendingSpotlight.first_air_date || "").slice(0, 4)) || undefined,
      tmdb: {
        id: trendingSpotlight.id,
        type: trendingSpotlight.media_type,
        vote_average: trendingSpotlight.vote_average,
        vote_count: trendingSpotlight.vote_count,
      },
    };

    getMovieGallery(movieLike)
      .then((gallery) => {
        if (!cancelled) setTrendingSpotlightGallery(gallery);
      })
      .catch(() => {
        if (!cancelled) setTrendingSpotlightGallery(null);
      });

    return () => {
      cancelled = true;
    };
  }, [isAndroidCompact, trendingSpotlight]);
  const spotlightPosterUrl = heroContinueSpotlight
    ? getContinuePoster(heroContinueSpotlight)
    : heroMovieSpotlight
      ? getPosterUrl(heroMovieSpotlight)
      : "";
  const spotlightTitle = heroContinueSpotlight
    ? heroContinueSpotlight.movieName
    : decodeUnicode(heroMovieSpotlight?.name || heroMovieSpotlight?.origin_name || heroMovieSpotlight?.original_name || heroMovieSpotlight?.slug || "");
  const openTrendingSpotlightSearch = () => {
    if (!trendingSpotlight) return;
    navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(trendingSpotlight))}`);
  };

  const openInternationalRanking = () => {
    navigate("/xep-hang");
  };

  if (isAndroidCompact) {
    return (
      <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-5 sm:px-8">
        <div className="cp-android-hero-card cp-reveal p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="cp-eyebrow">Tiếp tục</p>
              <h1 className="cp-title-page mt-1 whitespace-nowrap text-[clamp(1.35rem,6vw,1.95rem)]">Mở phim đang dở.</h1>
            </div>
            <Link to="/lich-su" className="cp-btn cp-btn-ghost shrink-0 whitespace-nowrap text-xs">
              Lịch sử
            </Link>
          </div>

          {continueItems.length > 0 ? (
            <div className="mt-4 space-y-3">
              {continueItems.slice(0, 2).map((item) => {
                const progress = getContinueProgressPercent(item);
                const completed = isContinueCompleted(item);
                const poster = getContinuePoster(item);
                return (
                  <Link
                    key={`${item.movieSlug}_${item.episodeName}`}
                    to={buildResumePlayerLink(item, { posterUrl: poster, origin: androidOrigin })}
                    className="cp-soft-row cp-android-primary-list-item flex items-center gap-3 p-3"
                  >
                    <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-xl bg-[#1b2130]">
                      {poster ? (
                        <img src={poster} alt={item.movieName} loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[10px] text-slate-500">CyPhim</div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
                        <div className="cp-progress-fill h-full" style={{ width: `${progress ?? 0}%` }} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-semibold text-white">{item.movieName}</p>
                      <p className="mt-1 text-xs text-slate-400">{formatEpisodeLabel(item.episodeName)}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {formatUpdatedTime(item.updatedAt)} · {completed ? "Hoàn thành" : progress === null ? "Đang đồng bộ tiến trình" : `${Math.round(progress)}% tiến trình`}
                      </p>
                    </div>
                    <span className="cp-btn cp-btn-primary px-3 py-2 text-xs">Mở</span>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
              Chưa có phim đang xem dở. Hãy tìm phim hoặc mở danh sách mới cập nhật.
            </div>
          )}
        </div>

        <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "40ms" }}>
          <p className="cp-eyebrow">Tìm nhanh</p>
          <h2 className="cp-title-section mt-1">Bạn muốn xem gì?</h2>
          <form onSubmit={onSearch} className="mt-4">
            <div className="flex items-center gap-2">
              <input
                value={searchKeyword}
                onChange={(event) => setSearchKeyword(event.target.value)}
                className="cp-input h-12 flex-1 px-4"
                placeholder="Tìm phim hoặc diễn viên..."
                aria-label="Tìm phim"
              />
              <button type="submit" className="cp-btn cp-btn-primary shrink-0 px-4">
                Tìm
              </button>
            </div>
          </form>

          <div className="cp-android-chip-row mt-3">
            {SEARCH_SHORTCUTS.map((chip) => (
              <Link key={chip.href} to={chip.href} className="cp-chip whitespace-nowrap">
                {chip.label}
              </Link>
            ))}
          </div>

          <div
            data-testid="android-home-search-schedule-divider"
            className="my-5 border-t border-white/10"
            aria-hidden="true"
          />
          <PersonalScheduleSection entries={scheduleEntries} loading={isScheduleLoading} error={scheduleError} />
        </div>

        <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "80ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Gợi ý nhanh</p>
              <h2 className="cp-title-section mt-1">Đang nổi bật</h2>
            </div>
            <Link to="/xep-hang" className="cp-btn cp-btn-ghost whitespace-nowrap text-xs">
              Bảng xếp hạng
            </Link>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <div className={`flex items-center gap-1 rounded-lg p-1 ${UI_CLASSNAMES.segmented}`}>
              <button
                type="button"
                onClick={() => setTrendingType("tv")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${trendingType === "tv" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                Series
              </button>
              <button
                type="button"
                onClick={() => setTrendingType("movie")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${trendingType === "movie" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                Phim lẻ
              </button>
            </div>
            <div className="cp-android-chip-row">
              {QUICK_REGIONS.map((item) => (
                <button key={item.code || "global"} type="button" onClick={() => setRegion(item.code)} className={regionButtonClass(item.code)}>
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {isTrendingLoading ? (
            <div className="mt-4 space-y-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="h-24 animate-pulse rounded-2xl bg-white/[0.04]" />
              ))}
            </div>
          ) : trendingRows.length > 0 ? (
            <div className="mt-4 space-y-3">
              {trendingRows.slice(0, 6).map((movie) => (
                <button
                  key={movie.id}
                  type="button"
                  onClick={() => navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`)}
                  className="cp-soft-row flex w-full items-center gap-3 p-3 text-left"
                >
                  <div className="h-24 w-16 shrink-0 overflow-hidden rounded-xl bg-[#1b2130]">
                    {getTrendingThumbnailUrl(movie) ? (
                      <img
                        src={getTrendingThumbnailUrl(movie)}
                        alt={getTmdbTitle(movie)}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-slate-500">Top</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-semibold text-white">{getTmdbTitle(movie)}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {movie.media_type === "tv" ? "Phim bộ" : "Phim lẻ"}
                      {movie.release_date ? ` · ${movie.release_date.slice(0, 4)}` : ""}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Mở tìm kiếm để xem ngay trong kho phim.</p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
              Chưa có dữ liệu gợi ý. Bạn vẫn có thể đi thẳng vào tìm kiếm hoặc mở kho phim.
            </div>
          )}
          {trendingError && <p className="mt-3 text-xs text-rose-300">{trendingError}</p>}
        </div>
      </section>
    );
  }

  return (
    <div className="w-full">
      <div className="cp-home-hero cp-reveal">
        <div className={`relative z-10 mx-auto w-full max-w-7xl ${isAndroidCompact ? "px-4 py-7" : "px-6 py-12 sm:px-10 sm:py-16 lg:py-18"}`}>
          {isAndroidCompact ? (
            <div className="cp-home-android-hub">
              <p className="cp-eyebrow">Android Flow</p>
              <h1 className="cp-title-page mt-2">Mở nhanh bộ phim tiếp theo của bạn.</h1>
              <p className="cp-subtitle mt-3">
                Tìm phim ngay, quay lại đúng tập đang dở hoặc đi thẳng vào luồng khám phá được tối ưu cho thao tác một tay.
              </p>

              <form onSubmit={onSearch} className="mt-5">
                <div className="flex items-center gap-2">
                  <input
                    value={searchKeyword}
                    onChange={(event) => setSearchKeyword(event.target.value)}
                    className="cp-input h-12 flex-1 px-4"
                    placeholder="Tìm phim, diễn viên, thể loại..."
                    aria-label="Tìm phim"
                  />
                  <button type="submit" className="cp-btn cp-btn-primary shrink-0">
                    Tìm
                  </button>
                </div>
              </form>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link
                  to={heroContinueSpotlight ? buildResumePlayerLink(heroContinueSpotlight, { posterUrl: getContinuePoster(heroContinueSpotlight), origin: androidOrigin }) : "/lich-su"}
                  className="cp-btn cp-btn-primary min-h-12 justify-center whitespace-nowrap text-sm"
                >
                  {heroContinueSpotlight ? isHeroContinueCompleted ? "Xem lại" : "Xem tiếp" : "Lịch sử"}
                </Link>
                <Link to={defaultCatalogHref} className="cp-btn cp-btn-ghost min-h-12 justify-center whitespace-nowrap text-sm">
                  Khám phá
                </Link>
              </div>

              <div className="cp-android-chip-row mt-3">
                {HOME_QUICK_LINKS.map((chip) => (
                  <Link key={chip.href} to={chip.href} className="cp-chip whitespace-nowrap">
                    {chip.label}
                  </Link>
                ))}
              </div>

              {(heroContinueSpotlight || heroMovieSpotlight) && (
                <div className="cp-detail-section mt-4 flex items-center gap-3 p-3">
                  {spotlightPosterUrl ? (
                    <img src={spotlightPosterUrl} alt={spotlightTitle} className="h-24 w-16 shrink-0 rounded-xl object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-24 w-16 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-xs text-slate-500">CyPhim</div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="cp-home-favorite-badge">Tiếp tục nhanh</p>
                    <p className="mt-2 line-clamp-2 text-sm font-semibold text-white">{spotlightTitle}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {heroContinueSpotlight
                        ? `${formatEpisodeLabel(heroContinueSpotlight.episodeName)} • ${isHeroContinueCompleted ? "Hoàn thành" : formatTime(getContinueResumeTime(heroContinueSpotlight))}`
                        : "Mở chi tiết để quay lại nhanh."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="cp-home-hero-shell">
              <div>
                <p className="cp-eyebrow">Dành cho bạn</p>

                <h1 className="cp-title-hero mt-5 max-w-2xl">
                  Kho phim riêng của bạn,<br className="hidden sm:block" />
                  theo nhịp xem của chính bạn.
                </h1>

                <p className="cp-hero-kicker mt-5">
                  Theo dõi series đang xem, mở lại đúng tập đang dở, tải video về máy và khám phá các bộ phim mới theo cách gọn gàng, đậm chất điện ảnh.
                </p>

                <form onSubmit={onSearch} className="mt-7 max-w-lg">
                  <div className="flex items-center gap-3">
                    <div className="relative flex-1">
                      <input
                        value={searchKeyword}
                        onChange={(event) => setSearchKeyword(event.target.value)}
                        className="cp-input h-13 px-4"
                        placeholder="Tìm phim, diễn viên, thể loại..."
                        aria-label="Tìm phim"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate("/tim-kiem")}
                      className="cp-btn cp-btn-ghost shrink-0"
                    >
                      Nâng cao
                    </button>
                  </div>
                </form>

                <div className="mt-4 flex flex-wrap gap-2">
                  {HOME_QUICK_LINKS.map((chip) => (
                    <Link key={chip.href} to={chip.href} className="cp-chip">
                      {chip.label}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="hidden lg:block cp-home-hero-visual">
                <div className="cp-home-poster-wall px-8 pt-6">
                  {heroPosterWall.map((entry, index) => (
                    <div
                      key={entry.key}
                      className="cp-home-poster-tile"
                      style={{ marginTop: index % 2 === 0 ? "2rem" : "0" }}
                    >
                      <img src={entry.image} alt={entry.title} className="aspect-[3/4] h-full w-full object-cover" loading="lazy" />
                    </div>
                  ))}
                </div>

                {(heroContinueSpotlight || heroMovieSpotlight) && (
                  <div className="cp-home-floating-card p-4">
                    <p className="cp-eyebrow">Đang xem gần đây</p>
                    <p className="mt-3 line-clamp-2 text-lg font-semibold text-white">
                      {heroContinueSpotlight
                        ? heroContinueSpotlight.movieName
                        : decodeUnicode(heroMovieSpotlight?.name || heroMovieSpotlight?.origin_name || heroMovieSpotlight?.original_name || heroMovieSpotlight?.slug || "")}
                    </p>
                    {heroContinueSpotlight && (
                      <p className="mt-2 text-sm text-slate-300">{formatEpisodeLabel(heroContinueSpotlight.episodeName)}</p>
                    )}
                    <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
                      <span>{continueItems.length > 0 ? `${continueItems.length} mục xem tiếp` : `${favorites.length} phim yêu thích`}</span>
                      <span>{trendingRows.length} xu hướng</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={`mx-auto w-full max-w-7xl ${isAndroidCompact ? "space-y-8 px-4 py-8" : "space-y-14 px-6 py-14 sm:px-10"}`}>
        {!isAndroidCompact && (heroContinueSpotlight || heroMovieSpotlight) && (
          <section className="cp-home-spotlight cp-reveal p-3 sm:p-4" style={{ animationDelay: "50ms" }}>
            <div
              className="cp-home-spotlight-media"
              style={{ backgroundImage: `url(${spotlightPosterUrl})` }}
              aria-hidden="true"
            />
            <div className="cp-home-spotlight-grid">
              <div>
                <p className="cp-eyebrow">Tiêu điểm hôm nay</p>
                <h2 className="cp-title-section cp-home-spotlight-title mt-2">
                  {spotlightTitle}
                </h2>
                <p className="cp-home-spotlight-copy mt-2 max-w-2xl text-sm leading-6 text-slate-300">
                  {heroContinueSpotlight
                    ? isHeroContinueCompleted
                      ? `${formatEpisodeLabel(heroContinueSpotlight.episodeName)} đã hoàn thành. Mở lại để xem từ đầu hoặc chọn tập tiếp theo trong player.`
                      : `Mở lại ngay ${formatEpisodeLabel(heroContinueSpotlight.episodeName)}, tiếp tục tại mốc ${formatTime(getContinueResumeTime(heroContinueSpotlight))}${heroContinueSpotlight.duration > 0 ? ` trên tổng ${formatTime(heroContinueSpotlight.duration)}` : ""}.`
                    : "Một phim trong thư viện cá nhân của bạn đang sẵn sàng để quay lại xem hoặc thêm vào nhịp xem mới tối nay."}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {heroContinueSpotlight ? (
                    <Link
                      to={buildResumePlayerLink(heroContinueSpotlight, { posterUrl: getContinuePoster(heroContinueSpotlight), origin: androidOrigin })}
                      className="cp-btn cp-btn-primary"
                    >
                      {isHeroContinueCompleted ? "Xem lại" : "Xem tiếp ngay"}
                    </Link>
                  ) : (
                    <Link to={`/phim/${heroMovieSpotlight?.slug || ""}`} className="cp-btn cp-btn-primary">
                      Mở chi tiết phim
                    </Link>
                  )}
                  <Link to="/lich-su" className="cp-btn cp-btn-ghost whitespace-nowrap">
                    Lịch sử
                  </Link>
                </div>
                <div className="cp-home-spotlight-stats mt-3">
                  <div className="cp-home-metric-pill">
                    <span className="cp-home-metric-icon">▶</span>
                    <span>
                      <strong>{continueItems.length}</strong>
                      <em>Xem tiếp</em>
                    </span>
                  </div>
                  <div className="cp-home-metric-pill cp-home-metric-pill--favorite">
                    <span className="cp-home-metric-icon">♥</span>
                    <span>
                      <strong>{favorites.length}</strong>
                      <em>Yêu thích</em>
                    </span>
                  </div>
                  <div className="cp-home-metric-pill">
                    <span className="cp-home-metric-icon">↗</span>
                    <span>
                      <strong>{trendingRows.length}</strong>
                      <em>Xu hướng</em>
                    </span>
                  </div>
                </div>
              </div>

              {!isAndroidCompact && (
                <div className="cp-home-spotlight-poster-card">
                  {spotlightPosterUrl ? (
                    <img src={spotlightPosterUrl} alt={spotlightTitle} loading="lazy" />
                  ) : (
                    <div className="cp-home-spotlight-poster-fallback">CyPhim</div>
                  )}
                  <div className="cp-home-spotlight-poster-meta">
                    <span>{heroContinueSpotlight ? isHeroContinueCompleted ? "Hoàn thành" : "Đang xem" : "Thư viện"}</span>
                    <strong>{heroContinueSpotlight ? formatEpisodeLabel(heroContinueSpotlight.episodeName) : "Sẵn sàng mở lại"}</strong>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {continueItems.length > 0 && (
          <section id="xem-tiep-chi-tiet" className="cp-reveal" style={{ animationDelay: "80ms" }}>
            <div className="cp-section-header">
              <h2 className="cp-title-section">Xem tiếp</h2>
              <Link to="/lich-su" className="cp-section-link">Xem tất cả →</Link>
            </div>
            <div className={`grid gap-3 ${isAndroidCompact ? "sm:grid-cols-1" : "sm:grid-cols-2 xl:grid-cols-3"}`}>
              {continueItems.map((item) => {
                const progress = getContinueProgressPercent(item);
                const completed = isContinueCompleted(item);
                const poster = getContinuePoster(item);
                const tracker = getEpisodeTrackerEntry(item.movieSlug);
                const hasNewEpisode = Boolean(tracker?.hasNewEpisode);
                return (
                  <Link
                    key={`${item.movieSlug}_${item.episodeName}`}
                    to={buildResumePlayerLink(item, { posterUrl: poster, origin: androidOrigin })}
                    className="cp-home-list-row group flex gap-4 p-4 transition-colors hover:bg-white/[0.04]"
                  >
                    <div className="relative h-[96px] w-[66px] shrink-0 overflow-hidden rounded-lg bg-[#1b2130]">
                      {poster ? (
                        <img src={poster} alt={item.movieName} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-slate-600">—</div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
                        <div className="cp-progress-fill h-full" style={{ width: `${progress ?? 0}%` }} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 py-0.5">
                      <p className="line-clamp-2 text-[0.875rem] font-semibold leading-snug text-slate-100 group-hover:text-white">{item.movieName}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <p className="text-xs text-slate-500">{formatEpisodeLabel(item.episodeName)}</p>
                        {hasNewEpisode && tracker?.lastKnownEpisode && (
                          <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                            Tập mới: {formatEpisodeLabel(tracker.lastKnownEpisode)}
                          </span>
                        )}
                      </div>
                      <p className={`mt-1 ${UI_CLASSNAMES.subtleMetaText}`}>
                        {completed
                          ? `${formatUpdatedTime(item.updatedAt)} • Hoàn thành`
                          : `${formatUpdatedTime(item.updatedAt)} • Dừng ở ${formatTime(getContinueResumeTime(item))}${item.duration > 0 ? ` / ${formatTime(item.duration)}` : ""}`}
                      </p>
                      <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                        <span>{completed ? "Hoàn thành" : progress === null ? "Đang đồng bộ tiến trình" : `${Math.round(progress)}% tiến trình`}</span>
                        <span>{completed ? "Xem lại" : "Mở lại"}</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <PersonalScheduleSection entries={scheduleEntries} loading={isScheduleLoading} error={scheduleError} />

        <section id="xu-huong-quoc-te" className="cp-reveal" style={{ animationDelay: "60ms" }}>
          <div className="cp-section-header">
            <div>
              <h2 className="cp-title-section">Xu hướng quốc tế</h2>
              <p className="mt-1 text-xs text-slate-500">Một tiêu điểm lớn và danh sách phim nổi bật theo khu vực từ TMDB.</p>
            </div>
            <div className={`flex items-center gap-1 rounded-lg p-1 ${UI_CLASSNAMES.segmented}`}>
              <button
                type="button"
                onClick={() => setTrendingType("tv")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${trendingType === "tv" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                Series
              </button>
              <button
                type="button"
                onClick={() => setTrendingType("movie")}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${trendingType === "movie" ? UI_CLASSNAMES.segmentedOptionActive : UI_CLASSNAMES.segmentedOptionIdle}`}
              >
                Phim lẻ
              </button>
            </div>
          </div>

          <div className="mb-6 flex flex-wrap gap-2">
            {QUICK_REGIONS.map((item) => (
              <button key={item.code || "global"} type="button" onClick={() => setRegion(item.code)} className={regionButtonClass(item.code)}>
                {item.label}
              </button>
            ))}
          </div>

          {trendingError && <p className="text-sm text-rose-400">{trendingError}</p>}

          {isTrendingLoading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {Array.from({ length: HOME_TRENDING_PREVIEW_LIMIT }).map((_, index) => (
                <div key={index} className="h-[76px] animate-pulse rounded-xl bg-white/[0.03]" />
              ))}
            </div>
          ) : trendingSpotlight ? (
            <div className={`grid gap-4 ${isAndroidCompact ? "xl:grid-cols-1" : "xl:grid-cols-[minmax(0,1.08fr)_minmax(320px,0.92fr)]"}`}>
              <article className="cp-home-spotlight group p-3 sm:p-4 text-left">
                <div
                  className="cp-home-spotlight-media"
                  style={{ backgroundImage: `url(${trendingSpotlightBackgroundUrl})` }}
                  aria-hidden="true"
                />
                <div className="cp-home-spotlight-grid">
                  <div>
                    <p className="cp-eyebrow">Top 1 khu vực {region || "toàn cầu"}</p>
                    <h3 className="cp-title-section cp-home-spotlight-title mt-2 max-w-2xl">{getTmdbTitle(trendingSpotlight)}</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="cp-chip">{trendingType === "tv" ? "Series" : "Phim lẻ"}</span>
                      <span className="cp-chip">★ {trendingSpotlight.vote_average.toFixed(1)}</span>
                      {trendingSpotlight.release_date && <span className="cp-chip">{trendingSpotlight.release_date.slice(0, 4)}</span>}
                    </div>
                    <p className="cp-home-spotlight-copy mt-2 max-w-2xl text-sm leading-6 text-slate-300">
                      {trendingSpotlight.overview?.trim()
                        ? trendingSpotlight.overview
                        : "Tiêu đề đang có sức hút cao nhất trong danh sách xu hướng hiện tại. Mở tìm kiếm để xem thêm các lựa chọn cùng nhịp thịnh hành."}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={openTrendingSpotlightSearch} className="cp-btn cp-btn-primary">
                        Mở tìm kiếm theo phim này
                      </button>
                      <button type="button" onClick={openInternationalRanking} className="cp-btn cp-btn-ghost">
                        Theo dõi thêm xu hướng
                      </button>
                    </div>
                  </div>

                  {!isAndroidCompact && (
                    <div className="cp-home-trending-hero-poster">
                      {trendingSpotlightPosterUrl ? (
                        <>
                          <div className="cp-home-trending-hero-poster__frame" />
                          <img src={trendingSpotlightPosterUrl} alt={getTmdbTitle(trendingSpotlight)} loading="lazy" />
                          <div className="cp-home-trending-hero-poster__meta">
                            <span>Top 1 · {region || "Global"}</span>
                            <strong>★ {trendingSpotlight.vote_average.toFixed(1)} · {trendingSpotlight.media_type === "tv" ? "Series" : "Phim lẻ"}</strong>
                          </div>
                        </>
                      ) : (
                        <div className="cp-home-spotlight-poster-fallback">Top 1</div>
                      )}
                    </div>
                  )}
                </div>
              </article>

              <div id="xu-huong-danh-sach" className="cp-detail-section p-3 sm:p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="cp-eyebrow">Danh sách nổi bật</p>
                    <p className="mt-1 text-sm text-slate-400">Các tiêu đề đang lên cùng nhịp với mục tiêu điểm.</p>
                  </div>
                  <span className="cp-chip">{trendingSecondary.length} mục</span>
                </div>

                <div className="space-y-1.5">
                  {trendingSecondary.map((movie, index) => (
                    <button
                      key={movie.id}
                      type="button"
                      onClick={() => navigate(`/tim-kiem?keyword=${encodeURIComponent(getTmdbTitle(movie))}`)}
                      className="group flex w-full items-center gap-3 rounded-[1.1rem] px-3 py-3 text-left transition-colors hover:bg-white/[0.05]"
                    >
                      <span className="w-6 shrink-0 text-center text-[11px] font-bold tabular-nums text-slate-600">
                        {index + 2}
                      </span>
                      <div className="h-[84px] w-[60px] shrink-0 overflow-hidden rounded-[0.95rem] bg-[#1b2130]">
                        {movie.poster_path ? (
                          <img
                            src={getTmdbPosterUrl(movie.poster_path, "w300")}
                            alt={getTmdbTitle(movie)}
                            loading="lazy"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[9px] text-slate-600">N/A</div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-[0.92rem] font-semibold leading-snug text-slate-100 group-hover:text-white">{getTmdbTitle(movie)}</p>
                        <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500">
                          <span>{movie.media_type === "tv" ? "Series" : "Phim lẻ"}</span>
                          <span>★ {movie.vote_average.toFixed(1)}</span>
                          {movie.release_date && <span>{movie.release_date.slice(0, 4)}</span>}
                        </div>
                        <p className="mt-2 line-clamp-2 text-[11px] leading-5 text-slate-400">
                          {movie.overview?.trim() || "Mở tìm kiếm để xem thêm nội dung liên quan tới phim này."}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="cp-detail-section p-5 text-sm text-slate-300">
              Chưa có dữ liệu xu hướng để hiển thị.
            </div>
          )}
        </section>

        {/* ── YÊU THÍCH ────────────────────────────────────────── */}
        <section className="cp-reveal" style={{ animationDelay: "100ms" }}>
          <div className="cp-section-header">
            <div>
              <p className="cp-eyebrow">Thư viện cá nhân</p>
              <h2 className="cp-title-section mt-1">Yêu thích</h2>
              <p className="mt-1 text-sm text-slate-500">
                {favorites.length > 0 ? `${favorites.length} phim đã lưu để quay lại nhanh.` : "Lưu phim bạn quan tâm để CyPhim ưu tiên hiển thị tại đây."}
              </p>
            </div>
            <Link to="/danh-sach-xem" className="cp-section-link">Danh sách xem →</Link>
          </div>

          {favorites.length === 0 ? (
            <div className="cp-panel py-14 text-center">
              <p className="text-sm text-slate-500">Bạn chưa có phim yêu thích nào.</p>
            <Link to={defaultCatalogHref} className="cp-btn cp-btn-primary mt-5 inline-flex text-xs">
              Khám phá phim ngay
            </Link>
            </div>
          ) : favoriteSpotlight ? (
            <div className="cp-home-favorites-layout">
              <article className="cp-home-favorite-hero group">
                <div className="cp-home-favorite-hero__backdrop" style={{ backgroundImage: `url(${getPosterUrl(favoriteSpotlight)})` }} aria-hidden="true" />
                <div className="cp-home-favorite-hero__poster">
                  <img
                    src={getPosterUrl(favoriteSpotlight)}
                    alt={decodeUnicode(favoriteSpotlight.name || favoriteSpotlight.origin_name || favoriteSpotlight.original_name || favoriteSpotlight.slug)}
                    loading="lazy"
                  />
                </div>
                <div className="cp-home-favorite-hero__body">
                  <span className="cp-home-favorite-badge">♥ Nổi bật trong yêu thích</span>
                  <h3>{decodeUnicode(favoriteSpotlight.name || favoriteSpotlight.origin_name || favoriteSpotlight.original_name || favoriteSpotlight.slug)}</h3>
                  <div className="cp-home-favorite-meta-row">
                    <span>{getMovieDisplayYear(favoriteSpotlight)}</span>
                    {favoriteSpotlight.quality && <span>{decodeUnicode(favoriteSpotlight.quality)}</span>}
                    {(favoriteSpotlight.current_episode || favoriteSpotlight.episode_current) && (
                      <span>{formatEpisodeLabel(favoriteSpotlight.current_episode || favoriteSpotlight.episode_current || "")}</span>
                    )}
                  </div>
                  <p>
                    Phim đã được ghim trong thư viện cá nhân. Mở chi tiết để xem tập, quản lý theo dõi hoặc tiếp tục thêm vào danh sách riêng.
                  </p>
                  <div className="cp-home-favorite-actions">
                    <Link to={`/phim/${favoriteSpotlight.slug}`} className="cp-btn cp-btn-primary text-xs">
                      Xem chi tiết
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        handleFavoriteToggle(favoriteSpotlight);
                      }}
                      className="cp-btn cp-btn-ghost text-xs"
                    >
                      Bỏ lưu
                    </button>
                  </div>
                </div>
              </article>

              <div className="cp-home-favorite-grid">
                {favoriteSecondaryPreview.map((movie, index) => {
                  const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
                  const episodeLabel = movie.current_episode || movie.episode_current || "";
                  const primaryCategory = movie.category?.[0]?.name ? decodeUnicode(movie.category[0].name) : "";
                  const compactMeta = [getMovieDisplayYear(movie), movie.quality ? decodeUnicode(movie.quality) : "", movie.lang ? decodeUnicode(movie.lang) : ""]
                    .filter(Boolean)
                    .slice(0, 2)
                    .join(" • ");
                  return (
                    <article key={movie.slug} className="cp-reveal group cp-home-favorite-card" style={{ animationDelay: `${120 + index * 40}ms` }}>
                      <Link to={`/phim/${movie.slug}`} className="cp-home-favorite-card__surface">
                        <img src={getPosterUrl(movie)} alt={title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04] group-hover:brightness-110" />
                        <div className="cp-home-favorite-card__poster-overlay" aria-hidden="true" />
                        <span className="cp-home-favorite-card__badge">♥ Đã lưu</span>
                        {primaryCategory && <span className="cp-home-favorite-card__tag">{primaryCategory}</span>}
                        {episodeLabel && <strong className="cp-home-favorite-card__episode">{formatEpisodeLabel(episodeLabel)}</strong>}
                        <div className="cp-home-favorite-card__body">
                          <div className="cp-home-favorite-card__header">
                            <h3 className="cp-home-favorite-card__title">
                              {title}
                            </h3>
                            {compactMeta && <p className="cp-home-favorite-card__subtitle">{compactMeta}</p>}
                          </div>
                        </div>
                      </Link>
                      <div className="cp-home-favorite-card__actions">
                        <Link to={`/phim/${movie.slug}`} className="cp-home-favorite-card__primary">
                          Xem
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            handleFavoriteToggle(movie);
                          }}
                          className="cp-home-favorite-card__remove"
                          aria-label={`Bỏ lưu ${title}`}
                        >
                          Bỏ lưu
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
              {hiddenFavoriteCount > 0 && !isAndroidCompact && (
                <div className="flex justify-end">
                  <Link to="/danh-sach-xem" className="cp-section-link">
                    Xem thêm {hiddenFavoriteCount} phim đã lưu →
                  </Link>
                </div>
              )}
            </div>
          ) : null}
        </section>

      </div>
    </div>
  );
}
