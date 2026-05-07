import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { AndroidBottomSheet } from "../components/AndroidBottomSheet";
import { AndroidThumbActionBar } from "../components/AndroidThumbActionBar";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { MovieCard } from "../components/MovieCard";
import { useAuth } from "../contexts/AuthContext";
import { isPlayableEpisode, normalizeAvailableServers } from "../domain/media/playback-sources";
import {
  appendAndroidOriginToSearchParams,
  createAndroidNavigationOrigin,
  getLocationHref,
  navigateBackWithFallback,
  resolveAndroidOriginFromLocationState,
  useAndroidBackHandler,
} from "../lib/android-navigation";
import { mediaRuntime } from "../runtime";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { decodeUnicode, getCategoryMovies, getMovieDetail, getNewMovies, getPosterUrl, searchMovies } from "../services/api";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { cloudRemoveFavorite, cloudUpsertFavorite } from "../services/cloud";
import { isFavorite, onLibraryUpdated, toggleFavorite } from "../services/library";
import { getMovieStatusMeta } from "../services/movie-status";
import {
  canOpenOfflineItemExternally,
  getOfflineDownloads,
  needsOfflineRemuxRedownload,
  onOfflineDownloadsUpdated,
  type OfflineDownloadItem,
} from "../services/offline-downloads";
import { chooseOfflineDownloadSource, type OfflineDownloadAvailabilityStatus } from "../services/offline-source";
import { formatEpisodeLabel, normalizeDescription } from "../services/text";
import { recordView } from "../services/trending";
import { translateToVietnamese } from "../services/translation";
import { addMovieToWatchlist, getLocalWatchlistsState, syncWatchlistsWithCloud } from "../services/watchlists";
import type { EpisodeItem, Movie, MovieDetail, Watchlist } from "../types/movie";

const EPISODES_PER_GROUP = 24;
const ANDROID_EPISODE_WINDOW_SIZE = 60;
const ANDROID_LARGE_EPISODE_RANGE_SIZE = 100;
const ANDROID_LARGE_EPISODE_THRESHOLD = 180;
const RELATED_MOVIES_LIMIT = 8;
const KEYWORD_STOP_WORDS = new Set(["phim", "the", "and", "movie", "season", "part"]);
const RELATED_FALLBACK_CATEGORY_SLUGS = ["hanh-dong", "tam-ly", "tinh-cam", "hoat-hinh"];

type OfflineEpisodeOption = {
  key: string;
  label: string;
  url: string;
  fileName: string;
  preferredKind: "hls" | "media";
  sourceType: "embed" | "hls" | "media";
  availabilityStatus: OfflineDownloadAvailabilityStatus;
  availabilityReason: string;
  downloadable: boolean;
  downloadId: string;
};

function chunkEpisodes<T>(items: T[], chunkSize: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += chunkSize) {
    result.push(items.slice(index, index + chunkSize));
  }
  return result;
}

function generateMovieKeywords(input: {
  title: string;
  originTitle: string;
  categories: string[];
  countries: string[];
  actors: string[];
}): string[] {
  const pool = [
    ...input.categories,
    ...input.countries,
    ...input.actors.slice(0, 4),
    ...input.title.split(/\s+/),
    ...input.originTitle.split(/\s+/),
  ];

  const normalized = pool
    .map((item) => decodeUnicode(item).trim())
    .map((item) => item.replace(/[()[\],.:;!?]/g, ""))
    .filter((item) => item.length >= 3)
    .filter((item) => !KEYWORD_STOP_WORDS.has(item.toLocaleLowerCase("vi")));

  return Array.from(new Set(normalized)).slice(0, 8);
}

function generateRelatedSearchQueries(input: { title: string; originTitle: string; actors: string[] }): string[] {
  const pool = [
    input.title,
    input.originTitle,
    ...input.actors.slice(0, 2),
  ]
    .map((item) => decodeUnicode(item).trim())
    .filter(Boolean);

  return Array.from(new Set(pool)).slice(0, 4);
}

function normalizePeople(value?: string[] | string): string[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function scoreRelatedMovie(
  currentMovie: MovieDetail["movie"],
  candidate: Movie,
  searchQueries: string[]
): number {
  const currentCategorySlugs = new Set((currentMovie.category || []).map((item) => item.slug).filter(Boolean));
  const currentCountrySlugs = new Set((currentMovie.country || []).map((item) => item.slug).filter(Boolean));
  const candidateCategorySlugs = new Set((candidate.category || []).map((item) => item.slug).filter(Boolean));
  const candidateCountrySlugs = new Set((candidate.country || []).map((item) => item.slug).filter(Boolean));
  const normalizedCandidateTitle = decodeUnicode(candidate.name || candidate.origin_name || "").toLocaleLowerCase("vi");
  const normalizedOriginTitle = decodeUnicode(candidate.origin_name || "").toLocaleLowerCase("vi");

  let score = 0;

  currentCategorySlugs.forEach((slug) => {
    if (candidateCategorySlugs.has(slug)) score += 4;
  });

  currentCountrySlugs.forEach((slug) => {
    if (candidateCountrySlugs.has(slug)) score += 2;
  });

  if (currentMovie.year && candidate.year) {
    const yearDistance = Math.abs(currentMovie.year - candidate.year);
    if (yearDistance === 0) score += 2;
    else if (yearDistance <= 1) score += 1;
  }

  searchQueries.forEach((query) => {
    const normalizedQuery = decodeUnicode(query).toLocaleLowerCase("vi");
    if (!normalizedQuery) return;
    if (normalizedCandidateTitle.includes(normalizedQuery)) score += 2;
    if (normalizedOriginTitle.includes(normalizedQuery)) score += 1;
  });

  if (candidate.quality && candidate.quality === currentMovie.quality) {
    score += 0.5;
  }

  return score;
}

export function MovieDetailPage() {
  useEpisodeTrackerSnapshot();
  const runtimeStatus = useRuntimeStatus();
  const { slug = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [favorite, setFavorite] = useState(false);
  const [watchlists, setWatchlists] = useState<Watchlist[]>([]);
  const [selectedWatchlistId, setSelectedWatchlistId] = useState("");
  const [watchlistMessage, setWatchlistMessage] = useState("");
  const [selectedEpisodeKeys, setSelectedEpisodeKeys] = useState<string[]>([]);
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [downloadSelectionMode, setDownloadSelectionMode] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState("");
  const [offlineDownloads, setOfflineDownloads] = useState<OfflineDownloadItem[]>(getOfflineDownloads());
  const [episodeActionBusyKey, setEpisodeActionBusyKey] = useState("");
  const [translatedDescription, setTranslatedDescription] = useState("");
  const [isTranslatingDescription, setIsTranslatingDescription] = useState(false);
  const [episodeGroupIndexes, setEpisodeGroupIndexes] = useState<Record<string, number>>({});
  const [selectedAndroidServerName, setSelectedAndroidServerName] = useState("");
  const [androidServerSheetOpen, setAndroidServerSheetOpen] = useState(false);
  const [androidEpisodeWindowStart, setAndroidEpisodeWindowStart] = useState(0);
  const [androidEpisodeJumpInput, setAndroidEpisodeJumpInput] = useState("");
  const [relatedMovies, setRelatedMovies] = useState<Movie[]>([]);
  const [isRelatedLoading, setIsRelatedLoading] = useState(false);
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const fallbackCatalogHref = "/danh-sach/phim-moi-cap-nhat";
  const androidOrigin = useMemo(
    () => resolveAndroidOriginFromLocationState(location.state),
    [location.state]
  );

  useEffect(() => {
    const sync = () => setOfflineDownloads(getOfflineDownloads());
    sync();
    return onOfflineDownloadsUpdated(sync);
  }, []);

  useEffect(() => {
    if (!slug) return;

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const payload = await getMovieDetail(slug);
        if (!cancelled) {
          setDetail(payload);
          setFavorite(isFavorite(payload.movie.slug));
          // Ghi nhận lượt xem cho trending engine
          recordView({
            slug: payload.movie.slug,
            name: payload.movie.name,
            posterUrl: payload.movie.poster_url || "",
            year: payload.movie.year,
            quality: payload.movie.quality,
            lang: payload.movie.lang
          });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không thể tải chi tiết phim");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    let cancelled = false;

    async function loadWatchlists() {
      try {
        await syncWatchlistsWithCloud();
      } catch {
        // Giữ màn chi tiết phim sống kể cả khi watchlist cloud đang lỗi hoặc schema cloud còn cũ.
      }
      if (cancelled) return;
      const state = getLocalWatchlistsState();
      setWatchlists(state.watchlists);
      setSelectedWatchlistId(state.watchlists[0]?.id || "");
    }

    void loadWatchlists();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const sourceDescription = normalizeDescription(detail?.movie?.content || "");
    setTranslatedDescription("");

    if (!sourceDescription) {
      setIsTranslatingDescription(false);
      return;
    }

    let cancelled = false;
    setIsTranslatingDescription(true);

    translateToVietnamese(sourceDescription)
      .then((translated) => {
        if (cancelled) return;
        if (translated && translated !== sourceDescription) {
          setTranslatedDescription(translated);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTranslatedDescription("");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsTranslatingDescription(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [detail?.movie?.content]);

  useEffect(() => {
    if (!detail?.movie?.slug) return;

    const syncFavoriteState = () => {
      setFavorite(isFavorite(detail.movie.slug));
    };

    syncFavoriteState();
    return onLibraryUpdated(syncFavoriteState);
  }, [detail?.movie?.slug]);

  const servers = useMemo(() => {
    return normalizeAvailableServers(detail);
  }, [detail]);

  const movieSlugForDownload = detail?.movie?.slug || slug;
  const offlineDownloadAvailable = runtimeStatus?.capabilities.offlineDownload ?? false;
  const isAndroidDevice = runtimeStatus?.config.device === "android";
  const androidExternalDownloadSupported = runtimeStatus?.config.androidExternalDownloadSupported ?? false;
  const androidRequiresExternalPlayback = runtimeStatus?.config.androidRequiresExternalPlayback ?? false;

  const episodeOptions = useMemo(() => {
    const options: OfflineEpisodeOption[] = [];
    servers.forEach((server) => {
      server.items.forEach((episode, episodeIndex) => {
        const offlineSource = chooseOfflineDownloadSource(episode, {
          androidNativeExternalPlayback: isAndroidDevice,
        });
        const label = formatEpisodeLabel(episode.name || `Tập ${episodeIndex + 1}`);
        const key = `${server.name}__${episode.slug || label}__${episodeIndex}`;
        options.push({
          key,
          label,
          url: offlineSource.sourceUrl,
          fileName: `${movieSlugForDownload}_${label}`,
          preferredKind: offlineSource.kind,
          sourceType: offlineSource.sourceType,
          availabilityStatus: offlineSource.status,
          availabilityReason: offlineSource.reason,
          downloadable: offlineSource.downloadable,
          downloadId: `${movieSlugForDownload}_${label}`,
        });
      });
    });
    return options;
  }, [isAndroidDevice, movieSlugForDownload, servers]);

  const episodeOptionMap = useMemo(() => new Map(episodeOptions.map((option) => [option.key, option])), [episodeOptions]);
  const offlineDownloadsMap = useMemo(() => new Map(offlineDownloads.map((item) => [item.id, item])), [offlineDownloads]);
  const downloadableEpisodeOptions = useMemo(() => episodeOptions.filter((option) => option.downloadable), [episodeOptions]);
  const selectableEpisodeOptions = useMemo(
    () =>
      downloadableEpisodeOptions.filter((option) => {
        const item = offlineDownloadsMap.get(option.downloadId);
        return item?.status !== "completed" && item?.status !== "downloading";
      }),
    [downloadableEpisodeOptions, offlineDownloadsMap]
  );

  const selectedEpisodeSet = useMemo(() => new Set(selectedEpisodeKeys), [selectedEpisodeKeys]);
  const totalPlayableEpisodes = useMemo(
    () => servers.reduce((total, server) => total + server.items.filter(isPlayableEpisode).length, 0),
    [servers]
  );
  const totalOfflineEmbeds = downloadableEpisodeOptions.length;

  const movie = detail?.movie;
  const poster = movie ? getPosterUrl(movie) : "";
  const directors = Array.isArray(movie?.director) ? movie.director : movie?.director ? [movie.director] : [];
  const actorList = useMemo(
    () => {
      const actorListRaw = normalizePeople(movie?.actor);
      const castListRaw = normalizePeople(movie?.casts);
      return Array.from(new Set([...actorListRaw, ...castListRaw].map((item) => decodeUnicode(item || "").trim()).filter(Boolean)));
    },
    [movie?.actor, movie?.casts]
  );
  const originTitle = decodeUnicode(movie?.origin_name || movie?.original_name || "");
  const movieDescription = translatedDescription || normalizeDescription(movie?.content || "");
  const showTranslationBadge = Boolean(translatedDescription);
  const currentMovieSlug = detail?.movie?.slug || "";
  const heroBackdrop = movie?.thumb_url || poster;
  const relatedKeywords = useMemo(
    () =>
      generateMovieKeywords({
        title: decodeUnicode(movie?.name || ""),
        originTitle,
        categories: (movie?.category || []).map((item) => item.name),
        countries: (movie?.country || []).map((item) => item.name),
        actors: actorList,
      }),
    [movie?.name, movie?.category, movie?.country, originTitle, actorList]
  );
  const tracker = movie?.slug ? getEpisodeTrackerEntry(movie.slug) : null;
  const statusMeta = getMovieStatusMeta(movie?.current_episode || movie?.episode_current, movie?.total_episodes);
  const relatedSearchQueries = useMemo(
    () =>
      generateRelatedSearchQueries({
        title: decodeUnicode(movie?.name || ""),
        originTitle,
        actors: actorList,
      }),
    [movie?.name, originTitle, actorList]
  );

  useEffect(() => {
    if (!detail) return;
    let cancelled = false;

    async function loadRelatedMovies() {
      setIsRelatedLoading(true);

      try {
        const currentMovie = detail?.movie;
        if (!currentMovie) {
          setRelatedMovies([]);
          return;
        }

        const categorySlugs = (currentMovie.category || []).map((item) => item.slug).filter(Boolean).slice(0, 3);
        const countrySlugs = (currentMovie.country || []).map((item) => item.slug).filter(Boolean).slice(0, 2);
        const fallbackCategorySlugs = RELATED_FALLBACK_CATEGORY_SLUGS.filter((categorySlug) => !categorySlugs.includes(categorySlug)).slice(0, 2);

        const categoryPromises = categorySlugs.map((categorySlug) => getCategoryMovies("the-loai", categorySlug, 1));
        const fallbackCategoryPromises = fallbackCategorySlugs.map((categorySlug) => getCategoryMovies("the-loai", categorySlug, 1));
        const countryPromises = countrySlugs.map((countrySlug) => getCategoryMovies("quoc-gia", countrySlug, 1));
        const searchPromises = relatedSearchQueries.slice(0, 3).map((query) => searchMovies(query));
        const latestMoviesPromises = [getNewMovies(1), getNewMovies(2), getNewMovies(3)];

        const settledResults = await Promise.allSettled([
          ...categoryPromises,
          ...fallbackCategoryPromises,
          ...countryPromises,
          ...searchPromises,
          ...latestMoviesPromises,
        ]);

        if (cancelled) return;

        const combined = new Map<string, Movie>();

        settledResults.forEach((result) => {
          if (result.status !== "fulfilled") return;
          const items = Array.isArray(result.value)
            ? result.value
            : (result.value.items ?? []);

          items.forEach((item) => {
            if (!item.slug || item.slug === currentMovieSlug) return;
            if (!combined.has(item.slug)) {
              combined.set(item.slug, item);
            }
          });
        });

        const prioritizedItems = Array.from(combined.values())
          .map((item) => ({
            item,
            score: scoreRelatedMovie(currentMovie, item, relatedSearchQueries),
          }))
          .sort((left, right) => right.score - left.score || (right.item.year ?? 0) - (left.item.year ?? 0))
          .map((entry) => entry.item)
          .slice(0, isAndroidCompact ? 4 : RELATED_MOVIES_LIMIT);

        setRelatedMovies(prioritizedItems);
      } catch {
        if (!cancelled) {
          setRelatedMovies([]);
        }
      } finally {
        if (!cancelled) {
          setIsRelatedLoading(false);
        }
      }
    }

    loadRelatedMovies();
    return () => {
      cancelled = true;
    };
  }, [currentMovieSlug, detail, isAndroidCompact, relatedSearchQueries]);

  useEffect(() => {
    if (!isAndroidCompact) return;
    if (servers.length === 0) {
      setSelectedAndroidServerName("");
      setAndroidEpisodeWindowStart(0);
      setAndroidEpisodeJumpInput("");
      return;
    }
    setSelectedAndroidServerName((current) => {
      if (current && servers.some((server) => server.name === current)) {
        return current;
      }
      return servers[0]?.name || "";
    });
  }, [isAndroidCompact, servers]);

  useEffect(() => {
    if (!isAndroidCompact) return;
    setAndroidEpisodeWindowStart(0);
    setAndroidEpisodeJumpInput("");
  }, [isAndroidCompact, selectedAndroidServerName, slug]);

  useAndroidBackHandler(Boolean(isAndroidCompact), () =>
    navigateBackWithFallback(navigate, androidOrigin?.href || fallbackCatalogHref)
  );

  if (loading) {
    return (
      <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-8">
        <LoadingSkeleton rows={5} />
        <LoadingSkeleton rows={4} />
      </section>
    );
  }
  if (error) return <p className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8"><span className="cp-error inline-block">{error}</span></p>;
  if (!detail || !movie) {
    return <p className="mx-auto w-full max-w-7xl px-4 py-6 text-sm text-slate-300 sm:px-8">Không có dữ liệu phim.</p>;
  }

  const onToggleFavorite = () => {
    const next = toggleFavorite(movie);
    setFavorite(next);

    if (!user) return;
    if (next) {
      cloudUpsertFavorite(movie).catch(() => {
        // Không chặn UX nếu cloud lỗi.
      });
      return;
    }

    cloudRemoveFavorite(movie.slug).catch(() => {
      // Không chặn UX nếu cloud lỗi.
    });
  };

  const onAddToWatchlist = async () => {
    if (!selectedWatchlistId) {
      setWatchlistMessage("Bạn chưa chọn danh sách.");
      return;
    }

    await addMovieToWatchlist(selectedWatchlistId, movie);
    setWatchlistMessage("Đã thêm phim vào danh sách.");
  };

  const buildEpisodePlayerHref = (serverName: string, episode: EpisodeItem) => {
    const params = new URLSearchParams({
      embedUrl: episode.link_embed || "",
      m3u8Url: episode.link_m3u8 || "",
      movieSlug: movie.slug,
      episodeName: episode.name,
      episodeSlug: episode.slug || "",
      movieName: movie.name || movie.origin_name || movie.original_name || slug,
      posterUrl: poster || "",
      thumbUrl: movie.thumb_url || "",
      originName: movie.origin_name || movie.original_name || "",
      year: movie.year ? String(movie.year) : "",
      currentEpisode: movie.current_episode || "",
      episodeCurrent: movie.episode_current || "",
      serverName,
    });
    appendAndroidOriginToSearchParams(
      params,
      createAndroidNavigationOrigin("detail", getLocationHref(location), movie.slug)
    );
    return `/player?${params.toString()}`;
  };

  const firstPlayableEpisodeTarget = (() => {
    for (const server of servers) {
      const episode = server.items.find(isPlayableEpisode);
      if (episode) {
        return {
          serverName: server.name,
          episode,
        };
      }
    }

    return null;
  })();

  const onToggleEpisodeSelection = (key: string) => {
    setSelectedEpisodeKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((item) => item !== key);
      }
      return [...prev, key];
    });
  };

  const onSelectAllEpisodes = () => {
    setSelectedEpisodeKeys(selectableEpisodeOptions.map((option) => option.key));
  };

  const onClearEpisodeSelection = () => {
    setSelectedEpisodeKeys([]);
  };

  const onToggleDownloadSelectionMode = () => {
    if (!offlineDownloadAvailable) {
      setDownloadMessage(
        runtimeStatus?.config.device === "android"
          ? "Android offline hiện chỉ ưu tiên nguồn m3u8 để tải và remux ra file media mở bằng ứng dụng khác."
          : "Thiết bị hiện tại chưa có luồng tải offline khả dụng."
      );
      return;
    }

    setDownloadSelectionMode((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedEpisodeKeys([]);
        setDownloadMessage("");
      }
      return next;
    });
  };

  const onSelectEpisodeGroup = (serverName: string, groupIndex: number) => {
    setEpisodeGroupIndexes((prev) => ({
      ...prev,
      [serverName]: groupIndex,
    }));
  };

  const onBatchDownloadEpisodes = async () => {
    if (selectedEpisodeKeys.length === 0) {
      setDownloadMessage("Bạn chưa chọn tập để tải.");
      return;
    }

    const selected = downloadableEpisodeOptions.filter((option) => selectedEpisodeSet.has(option.key));
    if (selected.length === 0) {
      setDownloadMessage("Không tìm thấy tập hợp lệ để tải.");
      return;
    }

    setIsBatchDownloading(true);
    let success = 0;
    let failed = 0;

    try {
      for (let index = 0; index < selected.length; index += 1) {
        const episode = selected[index];
        setDownloadMessage(`Đang tải ${index + 1}/${selected.length}: ${episode.label}`);

        try {
          await mediaRuntime.startOfflineDownload({
            mediaId: `${movie.slug}__${episode.label}`,
            movieSlug: movie.slug,
            movieName: movie.name || movie.origin_name || movie.original_name || slug,
            episodeName: episode.label,
            posterUrl: poster || "",
            sourceUrl: episode.url,
            sourceType: episode.sourceType,
            preferredKind: episode.preferredKind,
          });
          success += 1;
        } catch (error) {
          console.error("Runtime batch download failed", error);
          failed += 1;
        }
      }

      setDownloadMessage(`Hoàn tất tải offline: thành công ${success}, lỗi ${failed}.`);
    } finally {
      setIsBatchDownloading(false);
    }
  };

  const handleOpenOfflineFile = async (option: OfflineEpisodeOption) => {
    setEpisodeActionBusyKey(option.key);
    try {
      await mediaRuntime.openOfflineItemExternallyById(option.downloadId);
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : "Không thể mở file đã tải.");
    } finally {
      setEpisodeActionBusyKey("");
    }
  };

  const handleStartOfflineDownload = async (option: OfflineEpisodeOption) => {
    if (!option.downloadable) {
      setDownloadMessage(option.availabilityReason);
      return;
    }

    setEpisodeActionBusyKey(option.key);
    try {
      await mediaRuntime.startOfflineDownload({
        mediaId: `${movie.slug}__${option.label}`,
        movieSlug: movie.slug,
        movieName: movie.name || movie.origin_name || movie.original_name || slug,
        episodeName: option.label,
        posterUrl: poster || "",
        sourceUrl: option.url,
        sourceType: option.sourceType,
        preferredKind: option.preferredKind,
      });
      setDownloadMessage(`Đã bắt đầu tải ${option.label}.`);
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : `Không thể tải ${option.label}.`);
    } finally {
      setEpisodeActionBusyKey("");
    }
  };

  const renderOfflineStatus = (option: OfflineEpisodeOption, downloadItem?: OfflineDownloadItem) => {
    if (downloadItem?.status === "completed") {
      if (needsOfflineRemuxRedownload(downloadItem)) {
        return <span className="text-[11px] text-amber-200">Bản tải cũ đang ở dạng HLS folder. Hãy tải lại để remux ra file media mở được trên Android.</span>;
      }
      const formatLabel = downloadItem.containerFormat ? downloadItem.containerFormat.toUpperCase() : "MEDIA";
      return <span className="text-[11px] text-emerald-300">Đã tải xong, sẵn sàng mở file. Định dạng {formatLabel}.</span>;
    }
    if (downloadItem?.status === "downloading") {
      return <span className="text-[11px] text-amber-200">{downloadItem.progressLabel}</span>;
    }
    if (downloadItem?.status === "failed") {
      const failureMeta = [downloadItem.failureCode, downloadItem.failureStep].filter(Boolean).join(" / ");
      return <span className="text-[11px] text-rose-300">{downloadItem.errorMessage || "Tải thất bại"}{failureMeta ? ` (${failureMeta})` : ""}</span>;
    }
    if (option.availabilityStatus === "downloadable-direct-media") {
      return <span className="text-[11px] text-emerald-200">Nguồn file media trực tiếp</span>;
    }
    if (option.availabilityStatus === "downloadable-hls") {
      return <span className="text-[11px] text-violet-200">Tải HLS rồi remux ra file media</span>;
    }
    if (option.availabilityStatus === "unsupported-android-embed") {
      return <span className="text-[11px] text-amber-200">{option.availabilityReason}</span>;
    }
    if (option.availabilityStatus === "downloadable-via-embed") {
      return <span className="text-[11px] text-sky-200">{isAndroidDevice ? option.availabilityReason : "Tải qua nguồn embed"}</span>;
    }
    return <span className="text-[11px] text-amber-200">{option.availabilityReason}</span>;
  };

  if (isAndroidCompact) {
    const androidServer = servers.find((server) => server.name === selectedAndroidServerName) || servers[0] || null;
    const androidEpisodes = androidServer?.items.filter((episode) => episode.link_embed || episode.link_m3u8) || [];
    const androidEpisodeCount = androidEpisodes.length;
    const useLargeEpisodeNavigator = androidEpisodeCount >= ANDROID_LARGE_EPISODE_THRESHOLD;
    const androidWindowSize = useLargeEpisodeNavigator ? ANDROID_EPISODE_WINDOW_SIZE : Math.max(ANDROID_EPISODE_WINDOW_SIZE, androidEpisodeCount || ANDROID_EPISODE_WINDOW_SIZE);
    const clampedWindowStart = Math.min(
      Math.max(0, androidEpisodeWindowStart),
      Math.max(0, androidEpisodeCount - androidWindowSize)
    );
    const visibleAndroidEpisodes = androidEpisodes.slice(clampedWindowStart, clampedWindowStart + androidWindowSize);
    const activeEpisodeWindow = {
      start: clampedWindowStart,
      end: Math.min(androidEpisodeCount, clampedWindowStart + androidWindowSize),
    };
    const androidEpisodeRanges = useLargeEpisodeNavigator
      ? Array.from({ length: Math.ceil(androidEpisodeCount / ANDROID_LARGE_EPISODE_RANGE_SIZE) }, (_, index) => {
          const start = index * ANDROID_LARGE_EPISODE_RANGE_SIZE;
          return {
            start,
            end: Math.min(androidEpisodeCount, start + ANDROID_LARGE_EPISODE_RANGE_SIZE),
          };
        })
      : [];
    const jumpToAndroidEpisode = (targetEpisodeNumber: number) => {
      const clampedTarget = Math.min(androidEpisodeCount, Math.max(1, targetEpisodeNumber));
      const targetIndex = clampedTarget - 1;
      const nextWindowStart = Math.floor(targetIndex / androidWindowSize) * androidWindowSize;
      setAndroidEpisodeWindowStart(nextWindowStart);
      setAndroidEpisodeJumpInput(String(clampedTarget));
    };

    return (
      <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-5 sm:px-8">
        <div className="cp-reveal" style={{ animationDelay: "10ms" }}>
          <button
            type="button"
            onClick={() => navigateBackWithFallback(navigate, androidOrigin?.href || fallbackCatalogHref)}
            className="cp-btn cp-btn-ghost min-h-11 text-sm"
          >
            Quay lại
          </button>
        </div>
        <div className="cp-detail-section cp-reveal p-4">
          <div className="flex gap-3">
            <div className="h-32 w-24 shrink-0 overflow-hidden rounded-2xl bg-[#1b2130]">
              {poster ? (
                <img src={poster} alt={decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug)} className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">CyPhim</div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="cp-eyebrow">Xem phim</p>
              <h1 className="mt-2 line-clamp-2 text-xl font-semibold text-white">
                {decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug)}
              </h1>
              <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-400">
                {movie.year && <span className="cp-chip">{movie.year}</span>}
                {movie.quality && <span className="cp-chip">{decodeUnicode(movie.quality)}</span>}
                <span className="cp-chip">{statusMeta.statusLabel}</span>
              </div>
              <p className="mt-3 line-clamp-3 text-sm text-slate-300">
                {movieDescription || "Mở tập bên dưới để bắt đầu xem ngay."}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {firstPlayableEpisodeTarget ? (
              <Link
                to={buildEpisodePlayerHref(firstPlayableEpisodeTarget.serverName, firstPlayableEpisodeTarget.episode)}
                className="cp-btn cp-btn-primary min-h-12 justify-center text-sm"
              >
                Xem ngay
              </Link>
            ) : (
              <span className="cp-btn cp-btn-ghost min-h-12 justify-center text-sm opacity-60">Chưa có nguồn phát</span>
            )}
            <button
              type="button"
              onClick={() => onToggleFavorite()}
              className="cp-btn cp-btn-ghost min-h-12 justify-center text-sm"
            >
              {favorite ? "Bỏ lưu" : "Lưu phim"}
            </button>
          </div>
        </div>

        <AndroidThumbActionBar labelledBy="danh-sach-tap-title">
          {firstPlayableEpisodeTarget ? (
            <Link
              to={buildEpisodePlayerHref(firstPlayableEpisodeTarget.serverName, firstPlayableEpisodeTarget.episode)}
              className="cp-btn cp-btn-primary justify-center"
            >
              Xem ngay
            </Link>
          ) : (
            <span className="cp-btn cp-btn-ghost justify-center opacity-60">Chưa có</span>
          )}
          <button
            type="button"
            onClick={() => document.getElementById("danh-sach-tap")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="cp-btn cp-btn-ghost justify-center"
          >
            Tập
          </button>
          <button
            type="button"
            aria-pressed={favorite}
            onClick={() => onToggleFavorite()}
            className={`cp-btn justify-center ${favorite ? "cp-btn-primary" : "cp-btn-ghost"}`}
          >
            {favorite ? "Đã lưu" : "Lưu"}
          </button>
        </AndroidThumbActionBar>

        <div id="danh-sach-tap" className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "40ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Phát ngay</p>
              <h2 id="danh-sach-tap-title" className="cp-title-section mt-1">Danh sách tập</h2>
            </div>
            <span className="cp-chip">{totalPlayableEpisodes} tập</span>
          </div>

          {servers.length > 1 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setAndroidServerSheetOpen(true)}
                className="cp-android-sheet-option"
                aria-haspopup="dialog"
              >
                <span>
                Chọn server: {androidServer?.name || "Mặc định"}
                </span>
                <span>Đổi</span>
              </button>
            </div>
          )}

          {downloadMessage && (
            <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
              {downloadMessage}
            </p>
          )}

          {useLargeEpisodeNavigator && (
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1">
                  <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Nhảy tới tập</span>
                  <input
                    type="number"
                    min={1}
                    max={androidEpisodeCount}
                    value={androidEpisodeJumpInput}
                    onChange={(event) => setAndroidEpisodeJumpInput(event.target.value)}
                    className="cp-input h-11 w-full"
                    placeholder={`1 - ${androidEpisodeCount}`}
                    aria-label="Nhảy tới tập"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const parsed = Number(androidEpisodeJumpInput);
                    if (!Number.isFinite(parsed) || parsed <= 0) return;
                    jumpToAndroidEpisode(parsed);
                  }}
                  className="cp-btn cp-btn-primary min-h-11 px-4 text-sm"
                >
                  Đi tới
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Đang xem cửa sổ tập {activeEpisodeWindow.start + 1}-{activeEpisodeWindow.end} trong tổng {androidEpisodeCount} tập.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {androidEpisodeRanges.map((range) => {
                  const active = activeEpisodeWindow.start >= range.start && activeEpisodeWindow.start < range.end;
                  return (
                    <button
                      key={`${range.start}-${range.end}`}
                      type="button"
                      onClick={() => setAndroidEpisodeWindowStart(range.start)}
                      className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                    >
                      {range.start + 1}-{range.end}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="mt-4 space-y-2">
            {androidEpisodes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
                Chưa có tập khả dụng trên server này.
              </div>
            ) : (
              visibleAndroidEpisodes.map((episode, index) => {
                const absoluteIndex = activeEpisodeWindow.start + index;
                return (
                <Link
                  key={`${androidServer?.name}-${episode.slug || episode.name || absoluteIndex}`}
                  to={buildEpisodePlayerHref(androidServer?.name || "", episode)}
                  className="cp-soft-row flex items-center justify-between gap-3 p-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{formatEpisodeLabel(episode.name || `Tập ${absoluteIndex + 1}`)}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{androidServer?.name || "Mặc định"} · Tập #{absoluteIndex + 1}</p>
                  </div>
                  <span className="cp-btn cp-btn-primary px-3 py-2 text-xs">Phát</span>
                </Link>
                );
              })
            )}
          </div>
        </div>

        <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "80ms" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Xem tiếp theo</p>
              <h2 className="cp-title-section mt-1">Có thể bạn cũng thích</h2>
            </div>
          </div>

          {isRelatedLoading ? (
            <div className="mt-4 grid grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <LoadingSkeleton key={index} rows={4} />
              ))}
            </div>
          ) : relatedMovies.length > 0 ? (
            <div className="mt-4 grid grid-cols-2 gap-3">
              {relatedMovies.map((relatedMovie) => (
                <MovieCard key={`${relatedMovie.slug}-${relatedMovie._id ?? ""}`} movie={relatedMovie} compact />
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
              Chưa lấy được gợi ý phù hợp.
            </div>
          )}
        </div>

        {androidServerSheetOpen && (
          <AndroidBottomSheet
            eyebrow="Android playback"
            title="Chọn server phát"
            ariaLabel="Chọn server phát"
            onClose={() => setAndroidServerSheetOpen(false)}
          >
            <div className="space-y-2">
              {servers.map((server) => (
                <button
                  key={server.name}
                  type="button"
                  onClick={() => {
                    setSelectedAndroidServerName(server.name);
                    setAndroidServerSheetOpen(false);
                  }}
                  className={`cp-android-sheet-option ${androidServer?.name === server.name ? "is-active" : ""}`}
                >
                  <span>{server.name}</span>
                  <span>{server.items.length} tập</span>
                </button>
              ))}
            </div>
          </AndroidBottomSheet>
        )}
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 sm:px-8">
      <div className="cp-detail-hero overflow-hidden p-4 sm:p-6">
        {poster && (
          <div
            className="absolute inset-0 bg-cover bg-center opacity-[0.2]"
            style={{ backgroundImage: `url(${poster})` }}
            aria-hidden="true"
          />
        )}
        {heroBackdrop && (
          <>
            <div
              className="absolute inset-0 bg-cover bg-center opacity-[0.18]"
              style={{ backgroundImage: `url(${heroBackdrop})` }}
              aria-hidden="true"
            />
          </>
        )}
        {poster && (
          <div className="cp-detail-poster-backdrop" aria-hidden="true">
            <img src={poster} alt="" className="h-full w-full object-cover" />
          </div>
        )}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(229,9,20,0.16),transparent_34%),radial-gradient(circle_at_bottom_left,rgba(216,162,76,0.12),transparent_26%),linear-gradient(135deg,rgba(2,6,23,0.78),rgba(15,23,42,0.56),rgba(2,6,23,0.88))]" aria-hidden="true" />

        <div className={`relative z-[1] grid gap-5 ${isAndroidCompact ? "xl:grid-cols-1" : "xl:grid-cols-[300px_minmax(0,1fr)]"}`}>
        <div className={`space-y-3 ${isAndroidCompact ? "" : "sm:sticky sm:top-24 sm:h-fit"}`}>
          <div className="cp-detail-sidebar overflow-hidden">
            {poster ? (
              <img src={poster} alt={movie.name} className="h-full w-full object-cover" />
            ) : (
              <div className="p-4 text-sm text-slate-500">Không có poster</div>
            )}
          </div>
          <div className="cp-detail-content space-y-3 p-3">
            {firstPlayableEpisodeTarget && (
              <Link
                to={buildEpisodePlayerHref(firstPlayableEpisodeTarget.serverName, firstPlayableEpisodeTarget.episode)}
                className="cp-btn cp-btn-primary w-full"
              >
                Xem ngay {formatEpisodeLabel(firstPlayableEpisodeTarget.episode.name || "Tập đầu")}
              </Link>
            )}
            <a href="#danh-sach-tap" className="cp-btn cp-btn-ghost w-full justify-center">
              Chọn tập để xem
            </a>
            <button
              type="button"
              aria-pressed={favorite}
              aria-label={favorite ? "Bỏ yêu thích phim này" : "Thêm phim này vào danh sách yêu thích"}
              onClick={onToggleFavorite}
              className={`cp-btn w-full ${favorite ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              {favorite ? "Đã yêu thích" : "Thêm vào yêu thích"}
            </button>
            {user && watchlists.length > 0 && (
              <>
                <select
                  value={selectedWatchlistId}
                  onChange={(event) => setSelectedWatchlistId(event.target.value)}
                  className="cp-select w-full"
                  aria-label="Chọn danh sách xem"
                >
                  {watchlists.map((watchlist) => (
                    <option key={watchlist.id} value={watchlist.id}>{watchlist.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onAddToWatchlist}
                  className="cp-btn cp-btn-secondary w-full"
                >
                  Thêm vào danh sách
                </button>
              </>
            )}
          </div>
        </div>

        <div className="cp-detail-content p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="cp-eyebrow">Hồ sơ phim</p>
              <h1 className="cp-title-page mt-2">{decodeUnicode(movie.name || movie.origin_name || movie.original_name || slug)}</h1>
            </div>
            {!isAndroidCompact && (
            <div className="flex w-full flex-wrap items-center gap-2 xl:w-auto">
              <span className="cp-chip">Poster làm nền</span>
              {heroBackdrop && <span className="cp-chip">Backdrop nổi bật</span>}
            </div>
            )}
          </div>

          {originTitle && <p className="cp-subtitle mt-1">{originTitle}</p>}

          <div className="mt-3 flex flex-wrap gap-2">
            {movie.year && <span className="cp-chip">Năm {movie.year}</span>}
            {movie.quality && <span className="cp-chip">{decodeUnicode(movie.quality)}</span>}
            {movie.lang && <span className="cp-chip">{decodeUnicode(movie.lang)}</span>}
            {movie.current_episode && <span className="cp-chip">{formatEpisodeLabel(movie.current_episode)}</span>}
            <span className="cp-chip">{statusMeta.statusLabel}</span>
            {statusMeta.totalEpisodesLabel && <span className="cp-chip">{statusMeta.totalEpisodesLabel}</span>}
            {typeof movie.tmdb?.vote_average === "number" && (
              <span className="cp-chip">TMDB {movie.tmdb.vote_average.toFixed(1)}</span>
            )}
            {typeof movie.imdb?.vote_average === "number" && (
              <span className="cp-chip">IMDb {movie.imdb.vote_average.toFixed(1)}</span>
            )}
            {tracker?.hasNewEpisode && tracker.lastKnownEpisode && (
              <span className="cp-chip">Tập mới: {formatEpisodeLabel(tracker.lastKnownEpisode)}</span>
            )}
          </div>

          {watchlistMessage && <p className="mt-2 inline-flex rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-200">{watchlistMessage}</p>}
          {isAndroidCompact && firstPlayableEpisodeTarget && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                to={buildEpisodePlayerHref(firstPlayableEpisodeTarget.serverName, firstPlayableEpisodeTarget.episode)}
                className="cp-btn cp-btn-primary text-sm"
              >
                Xem ngay
              </Link>
              <a href="#danh-sach-tap" className="cp-btn cp-btn-ghost text-sm">
                Danh sách tập
              </a>
            </div>
          )}
          <div className={`mt-6 grid gap-5 ${isAndroidCompact ? "xl:grid-cols-1" : "xl:grid-cols-[minmax(0,1.15fr)_minmax(280px,0.85fr)]"}`}>
            <div>
              <p className="whitespace-pre-line text-sm leading-7 text-slate-300">
                {movieDescription || "Đang cập nhật mô tả"}
              </p>
              {isTranslatingDescription && (
                <p className="mt-2 text-xs text-amber-300">Đang dịch mô tả sang tiếng Việt...</p>
              )}
              {showTranslationBadge && (
                <p className="mt-2 text-xs text-emerald-300">Bản dịch tự động từ mô tả gốc.</p>
              )}

              <div className="mt-6 grid gap-4 text-sm text-slate-300 sm:grid-cols-2">
                <p><span className="font-semibold text-white">Đạo diễn:</span> {decodeUnicode(directors.join(", ") || "Đang cập nhật")}</p>
                <p><span className="font-semibold text-white">Thời lượng:</span> {decodeUnicode(movie.time || "Đang cập nhật")}</p>
                <p>
                  <span className="font-semibold text-white">TMDB:</span>{" "}
                  {typeof movie.tmdb?.vote_average === "number"
                    ? `${movie.tmdb.vote_average.toFixed(1)}${movie.tmdb.vote_count ? ` (${movie.tmdb.vote_count.toLocaleString("vi-VN")} lượt)` : ""}`
                    : "Đang cập nhật"}
                </p>
                <p>
                  <span className="font-semibold text-white">IMDb:</span>{" "}
                  {typeof movie.imdb?.vote_average === "number"
                    ? `${movie.imdb.vote_average.toFixed(1)}${movie.imdb.vote_count ? ` (${movie.imdb.vote_count.toLocaleString("vi-VN")} lượt)` : ""}`
                    : "Đang cập nhật"}
                </p>
                <div>
                  <p className="font-semibold text-white">Thể loại</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(movie.category || []).length === 0 && <span>Đang cập nhật</span>}
                    {(movie.category || []).map((item) => (
                      <Link
                        key={item.slug}
                        to={`/the-loai/${encodeURIComponent(item.slug)}`}
                        className="cp-chip transition hover:border-cinema-accent/60 hover:text-white"
                      >
                        {decodeUnicode(item.name)}
                      </Link>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="font-semibold text-white">Quốc gia</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(movie.country || []).length === 0 && <span>Đang cập nhật</span>}
                    {(movie.country || []).map((item) => (
                      <Link
                        key={item.slug}
                        to={`/quoc-gia/${encodeURIComponent(item.slug)}`}
                        className="cp-chip transition hover:border-cinema-accent/60 hover:text-white"
                      >
                        {decodeUnicode(item.name)}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {!isAndroidCompact && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-[1.6rem] border border-white/10 bg-black/20">
                {heroBackdrop ? (
                  <div className="relative">
                    <img src={heroBackdrop} alt={movie.name} className="aspect-[16/10] w-full object-cover" />
                    <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent,rgba(2,6,23,0.72))]" />
                    <div className="absolute inset-x-0 bottom-0 p-4">
                      <p className="text-xs uppercase tracking-[0.28em] text-cinema-amber/80">Spotlight</p>
                      <p className="mt-2 text-sm font-semibold text-white">
                        {statusMeta.statusLabel}{statusMeta.totalEpisodesLabel ? ` • ${statusMeta.totalEpisodesLabel}` : ""}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex aspect-[16/10] items-center justify-center text-sm text-slate-500">Không có ảnh nền</div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[11px] uppercase tracking-[0.22em] text-slate-500">Theo dõi</p>
                  <p className="mt-2 text-lg font-semibold text-white">
                    {tracker?.lastSeenEpisode ? formatEpisodeLabel(tracker.lastSeenEpisode) : "Chưa xem"}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Tập gần nhất bạn đã mở trong ứng dụng.</p>
                </div>
                <div className="rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-4">
                  <p className="text-[11px] uppercase tracking-[0.22em] text-slate-500">Cập nhật</p>
                  <p className="mt-2 text-lg font-semibold text-white">
                    {tracker?.lastKnownEpisode ? formatEpisodeLabel(tracker.lastKnownEpisode) : formatEpisodeLabel(movie.current_episode || "Đang cập nhật")}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">Snapshot tập mới nhất mà app đang biết.</p>
                </div>
              </div>

              <div className="rounded-[1.3rem] border border-white/10 bg-white/[0.04] p-4">
                <p className="text-[11px] uppercase tracking-[0.22em] text-slate-500">Diễn viên nổi bật</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {actorList.length === 0 && <span className="text-sm text-slate-400">Đang cập nhật</span>}
                  {actorList.slice(0, 8).map((actor) => (
                    <Link
                      key={actor}
                      to={`/dien-vien/${encodeURIComponent(actor)}`}
                      className="cp-chip transition hover:border-cinema-accent/60 hover:text-white"
                    >
                      {actor}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
            )}
          </div>
        </div>
        </div>
      </div>

      <div id="danh-sach-tap" className="cp-detail-section p-4 sm:p-6">
        {relatedKeywords.length > 0 && (
          <div className="mb-5">
            <h2 className="mb-2 text-lg font-semibold text-white">Khám phá theo từ khóa</h2>
            <div className="flex flex-wrap gap-2">
              {relatedKeywords.map((keyword) => (
                <Link
                  key={keyword}
                  to={`/tu-khoa/${encodeURIComponent(keyword)}`}
                  className="cp-chip transition hover:border-cinema-accent/60 hover:text-white"
                >
                  {keyword}
                </Link>
              ))}
            </div>
          </div>
        )}

        <h2 className="mb-1 text-lg font-semibold text-white">Danh sách tập</h2>
        <p className="mb-3 text-xs text-slate-400">Tổng số tập khả dụng: {totalPlayableEpisodes}</p>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleDownloadSelectionMode}
            disabled={!offlineDownloadAvailable}
            className={`cp-btn text-xs ${downloadSelectionMode ? "cp-btn-primary" : "cp-btn-ghost"}`}
          >
            {downloadSelectionMode ? "Tắt chế độ chọn tập tải" : "Tải offline"}
          </button>
          {downloadSelectionMode && (
            <>
              <button
                type="button"
                onClick={onSelectAllEpisodes}
                className="cp-btn cp-btn-ghost text-xs"
              >
                Chọn tất cả tập có thể tải
              </button>
              <button
                type="button"
                onClick={onClearEpisodeSelection}
                className="cp-btn cp-btn-ghost text-xs"
              >
                Bỏ chọn
              </button>
              <button
                type="button"
                onClick={() => {
                  onBatchDownloadEpisodes().catch(() => {
                    setDownloadMessage("Tải offline hàng loạt thất bại.");
                    setIsBatchDownloading(false);
                  });
                }}
                disabled={isBatchDownloading || selectedEpisodeKeys.length === 0}
                className="cp-btn cp-btn-secondary text-xs"
              >
                {isBatchDownloading ? "Đang tải..." : `Tải các tập đã chọn (${selectedEpisodeKeys.length})`}
              </button>
            </>
          )}
        </div>

        {downloadSelectionMode ? (
            <p className="mb-3 text-xs text-amber-200">
              {isAndroidDevice && androidRequiresExternalPlayback
                ? "Chế độ tải offline đang bật. Android sẽ ưu tiên nguồn m3u8, tải dữ liệu HLS rồi remux ra file media để mở bằng ứng dụng khác."
                : "Chế độ tải offline đang bật. Chỉ những tập có nguồn phù hợp mới được chọn để tải."}
            </p>
          ) : (
          <p className="mb-3 text-xs text-slate-400">
            Bấm trực tiếp vào tập để xem. Chỉ bật chế độ tải khi bạn cần chọn nhiều tập để tải offline.
          </p>
        )}

          {isAndroidDevice && androidExternalDownloadSupported && totalOfflineEmbeds === 0 && (
            <p className="mb-3 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              Android hiện chưa có tập nào có nguồn m3u8 phù hợp để tải và remux ra file media.
            </p>
          )}

        {!offlineDownloadAvailable && (
            <p className="mb-3 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {runtimeStatus?.config.device === "android"
                ? "Android offline hiện chỉ ổn định với nguồn m3u8 có thể remux ra file media rồi mở bằng ứng dụng khác."
                : "Thiết bị hiện tại chưa có luồng tải offline khả dụng."}
            </p>
          )}

        {downloadMessage && (
          <p className="mb-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
            {downloadMessage}
          </p>
        )}

        {downloadSelectionMode && totalOfflineEmbeds === 0 && (
          <p className="mb-3 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            Phim này hiện không có tập nào có nguồn m3u8 phù hợp để tải về máy trên Android.
          </p>
        )}

        {servers.length === 0 && <p className="text-sm text-slate-400">Chưa có tập phim</p>}

        <div className="space-y-4">
          {servers.map((server, serverIndex) => (
            <div key={`${server.name}-${serverIndex}`} className="rounded-[1.3rem] border border-white/10 bg-white/[0.03] p-3">
              {(() => {
                const episodeGroups = chunkEpisodes(server.items, EPISODES_PER_GROUP);
                const activeGroupIndex = Math.min(
                  episodeGroupIndexes[server.name] ?? 0,
                  Math.max(episodeGroups.length - 1, 0)
                );
                const visibleEpisodes = episodeGroups[activeGroupIndex] || [];

                return (
                  <>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{server.name}</p>
                      {episodeGroups.length > 1 && (
                        <div className="flex flex-wrap gap-2">
                          {episodeGroups.map((group, groupIndex) => {
                            const firstEpisode = formatEpisodeLabel(group[0]?.name || `${groupIndex * EPISODES_PER_GROUP + 1}`);
                            const lastEpisode = formatEpisodeLabel(group[group.length - 1]?.name || `${groupIndex * EPISODES_PER_GROUP + group.length}`);
                            const isActive = groupIndex === activeGroupIndex;

                            return (
                              <button
                                key={`${server.name}-group-${groupIndex}`}
                                type="button"
                                onClick={() => onSelectEpisodeGroup(server.name, groupIndex)}
                                className={`cp-chip border text-xs transition ${isActive ? "border-cinema-accent/60 bg-cinema-accent/15 text-white" : "hover:border-white/30 hover:text-white"}`}
                              >
                                {firstEpisode === lastEpisode ? firstEpisode : `${firstEpisode} - ${lastEpisode}`}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {visibleEpisodes.map((episode, index) => {
                        const absoluteIndex = activeGroupIndex * EPISODES_PER_GROUP + index;
                        const canPlay = episode.link_embed || episode.link_m3u8;
                        const episodeLabel = formatEpisodeLabel(episode.name || `Tập ${absoluteIndex + 1}`);
                        const episodeKey = `${server.name}__${episode.slug || episodeLabel}__${absoluteIndex}`;
                        const offlineOption = episodeOptionMap.get(episodeKey);
                        const downloadItem = offlineOption ? offlineDownloadsMap.get(offlineOption.downloadId) : undefined;
                        if (!canPlay) {
                          return (
                            <span
                              key={`${server.name}-${episode.name}-${absoluteIndex}`}
                              className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 sm:text-sm"
                            >
                              {episodeLabel} (Không có nguồn phát)
                            </span>
                          );
                        }
                        return (
                          <div key={`${server.name}-${episode.name}-${absoluteIndex}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                            {downloadSelectionMode && (
                              <label className={`inline-flex items-center gap-2 rounded-lg border px-2 py-1.5 text-xs ${offlineOption?.downloadable ? "cursor-pointer border-white/10 bg-white/[0.03] text-slate-200" : "cursor-not-allowed border-white/5 bg-white/[0.02] text-slate-500"}`}>
                                <input
                                  type="checkbox"
                                  checked={selectedEpisodeSet.has(episodeKey)}
                                  onChange={() => onToggleEpisodeSelection(episodeKey)}
                                  disabled={!offlineOption?.downloadable || downloadItem?.status === "completed" || downloadItem?.status === "downloading"}
                                  className="h-3.5 w-3.5 accent-cinema-accent"
                                />
                                Chọn
                              </label>
                            )}
                            <Link
                              className="cp-btn cp-btn-primary text-xs sm:text-sm"
                              to={buildEpisodePlayerHref(server.name, episode)}
                            >
                              {episodeLabel}
                            </Link>
                            {isAndroidDevice && offlineOption && downloadItem?.status === "completed" && canOpenOfflineItemExternally(downloadItem) && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleOpenOfflineFile(offlineOption).catch(() => {
                                    setEpisodeActionBusyKey("");
                                  });
                                }}
                                disabled={episodeActionBusyKey === episodeKey}
                                className="cp-btn cp-btn-secondary text-xs"
                              >
                                {episodeActionBusyKey === episodeKey ? "Đang mở..." : "Mở file"}
                              </button>
                            )}
                            {isAndroidDevice && offlineOption && downloadItem?.status === "completed" && needsOfflineRemuxRedownload(downloadItem) && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleStartOfflineDownload(offlineOption).catch(() => {
                                    setEpisodeActionBusyKey("");
                                  });
                                }}
                                disabled={episodeActionBusyKey === episodeKey}
                                className="cp-btn cp-btn-ghost text-xs"
                              >
                                {episodeActionBusyKey === episodeKey ? "Đang tải lại..." : "Tải lại để remux"}
                              </button>
                            )}
                            {isAndroidDevice && offlineOption && downloadItem?.status === "failed" && offlineOption.downloadable && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleStartOfflineDownload(offlineOption).catch(() => {
                                    setEpisodeActionBusyKey("");
                                  });
                                }}
                                disabled={episodeActionBusyKey === episodeKey}
                                className="cp-btn cp-btn-ghost text-xs"
                              >
                                {episodeActionBusyKey === episodeKey ? "Đang thử lại..." : "Thử lại"}
                              </button>
                            )}
                            {isAndroidDevice && offlineOption && !downloadItem && offlineOption.downloadable && (
                              <button
                                type="button"
                                onClick={() => {
                                  handleStartOfflineDownload(offlineOption).catch(() => {
                                    setEpisodeActionBusyKey("");
                                  });
                                }}
                                disabled={episodeActionBusyKey === episodeKey || !offlineDownloadAvailable}
                                className="cp-btn cp-btn-ghost text-xs"
                              >
                                {episodeActionBusyKey === episodeKey ? "Đang tải..." : "Tải về máy"}
                              </button>
                            )}
                            {isAndroidDevice && downloadItem?.status === "downloading" && (
                              <button type="button" disabled className="cp-btn cp-btn-ghost text-xs">
                                {typeof downloadItem.progressPercent === "number" ? `${downloadItem.progressPercent}%` : "Đang tải"}
                              </button>
                            )}
                            </div>
                            {isAndroidDevice && offlineOption && (
                              <div className="mt-2">
                                {renderOfflineStatus(offlineOption, downloadItem)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>
          ))}
        </div>
      </div>

      <div className="cp-detail-section p-4 sm:p-6">
        <div className="cp-section-header">
          <div>
            <h2 className="cp-title-section">Có thể bạn cũng thích</h2>
            <p className="mt-1 text-xs text-slate-500">Gợi ý được chấm điểm từ thể loại, quốc gia, năm phát hành và độ gần tên phim.</p>
          </div>
        </div>

        {isRelatedLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <LoadingSkeleton key={index} rows={4} />
            ))}
          </div>
        ) : relatedMovies.length > 0 ? (
          <div className={isAndroidCompact ? "grid grid-cols-2 gap-3" : "cp-grid-movies"}>
            {relatedMovies.map((relatedMovie) => (
              <MovieCard key={`${relatedMovie.slug}-${relatedMovie._id ?? ""}`} movie={relatedMovie} compact={isAndroidCompact} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] px-4 py-6 text-center">
            <p className="text-sm font-medium text-white">Chưa lấy được gợi ý phù hợp.</p>
            <p className="mt-1 text-xs text-slate-400">Tôi sẽ tiếp tục fallback theo phim mới cập nhật ở lượt mở tiếp theo nếu nguồn hiện tại quá ít dữ liệu.</p>
          </div>
        )}
      </div>
    </section>
  );
}
