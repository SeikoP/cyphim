import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { useAuth } from "../contexts/AuthContext";
import { decodeUnicode, getMovieDetail, getPosterUrl } from "../services/api";
import { cloudRemoveFavorite, cloudUpsertFavorite } from "../services/cloud";
import { isFavorite, toggleFavorite } from "../services/library";
import { beginOfflineDownload, completeOfflineDownload, failOfflineDownload, updateOfflineDownload } from "../services/offline-downloads";
import { recordView } from "../services/trending";
import { addMovieToWatchlist, getLocalWatchlistsState, syncWatchlistsWithCloud } from "../services/watchlists";
import type { EpisodeItem, MovieDetail, Watchlist } from "../types/movie";

export function MovieDetailPage() {
  const { slug = "" } = useParams();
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
  const [downloadMessage, setDownloadMessage] = useState("");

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
      await syncWatchlistsWithCloud();
      if (cancelled) return;
      const state = getLocalWatchlistsState();
      setWatchlists(state.watchlists);
      setSelectedWatchlistId(state.watchlists[0]?.id || "");
    }

    loadWatchlists();
    return () => {
      cancelled = true;
    };
  }, []);

  const servers = useMemo(() => {
    if (!detail) return [] as Array<{ name: string; items: EpisodeItem[] }>;

    return detail.episodes
      .map((server, index) => {
        const items = Array.isArray(server.items)
          ? server.items
          : Array.isArray(server.server_data)
            ? server.server_data
            : [];
        return {
          name: decodeUnicode(server.server_name || `Server ${index + 1}`),
          items
        };
      })
      .filter((server) => server.items.length > 0);
  }, [detail]);

  const movieSlugForDownload = detail?.movie?.slug || slug;

  const episodeOptions = useMemo(() => {
    const options: Array<{ key: string; label: string; url: string; fileName: string }> = [];
    servers.forEach((server, serverIndex) => {
      server.items.forEach((episode, episodeIndex) => {
        const sourceUrl = episode.link_m3u8 || episode.link_embed || "";
        if (!sourceUrl) return;
        const label = decodeUnicode(episode.name || `Tập ${episodeIndex + 1}`);
        const key = `${server.name}__${episode.slug || label}__${episodeIndex}`;
        options.push({
          key,
          label,
          url: sourceUrl,
          fileName: `${movieSlugForDownload}_${label}`,
        });
      });
    });
    return options;
  }, [movieSlugForDownload, servers]);

  const selectedEpisodeSet = useMemo(() => new Set(selectedEpisodeKeys), [selectedEpisodeKeys]);

  if (loading) {
    return (
      <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-8">
        <LoadingSkeleton rows={5} />
        <LoadingSkeleton rows={4} />
      </section>
    );
  }
  if (error) return <p className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8"><span className="cp-error inline-block">{error}</span></p>;
  if (!detail) {
    return <p className="mx-auto w-full max-w-7xl px-4 py-6 text-sm text-slate-300 sm:px-8">Không có dữ liệu phim.</p>;
  }

  const movie = detail.movie;
  const poster = getPosterUrl(movie);
  const directors = Array.isArray(movie.director) ? movie.director : movie.director ? [movie.director] : [];
  const normalizePeople = (value?: string[] | string): string[] => {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
  };
  const actorListRaw = normalizePeople(movie.actor);
  const castListRaw = normalizePeople(movie.casts);
  const actorList = Array.from(new Set([...actorListRaw, ...castListRaw].map((item) => decodeUnicode(item || "").trim()).filter(Boolean)));
  const originTitle = decodeUnicode(movie.origin_name || movie.original_name || "");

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

  const onToggleEpisodeSelection = (key: string) => {
    setSelectedEpisodeKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((item) => item !== key);
      }
      return [...prev, key];
    });
  };

  const onSelectAllEpisodes = () => {
    setSelectedEpisodeKeys(episodeOptions.map((option) => option.key));
  };

  const onClearEpisodeSelection = () => {
    setSelectedEpisodeKeys([]);
  };

  const onBatchDownloadEpisodes = async () => {
    if (selectedEpisodeKeys.length === 0) {
      setDownloadMessage("Bạn chưa chọn tập để tải.");
      return;
    }

    if (!isTauri()) {
      setDownloadMessage("Tải offline chỉ hoạt động trong ứng dụng Tauri Desktop/Android.");
      return;
    }

    const selected = episodeOptions.filter((option) => selectedEpisodeSet.has(option.key));
    if (selected.length === 0) {
      setDownloadMessage("Không tìm thấy tập hợp lệ để tải.");
      return;
    }

    setIsBatchDownloading(true);
    let success = 0;
    let failed = 0;

    // Setup progress listener
    const { listen } = await import("@tauri-apps/api/event");
    const progressListeners = new Map<string, () => void>();

    try {
      for (let index = 0; index < selected.length; index += 1) {
        const episode = selected[index];
        setDownloadMessage(`Đang tải ${index + 1}/${selected.length}: ${episode.label}`);
        const task = beginOfflineDownload({
          movieSlug: movie.slug,
          movieName: movie.name || movie.origin_name || movie.original_name || slug,
          episodeName: episode.label,
          posterUrl: poster || "",
          sourceUrl: episode.url,
          kind: episode.url.toLowerCase().includes(".m3u8") ? "hls" : "media",
        });

        // Listen for this specific download's progress
        const unlisten = await listen<{ id: string; percent: number }>("download-progress", (event) => {
          if (event.payload.id === task.id) {
            updateOfflineDownload(task.id, {
              progressPercent: event.payload.percent,
              progressLabel: `Đang tải ${index + 1}/${selected.length}... ${event.payload.percent}%`,
            });
          }
        });
        progressListeners.set(task.id, unlisten);

        try {
          updateOfflineDownload(task.id, { progressLabel: `Đang tải ${index + 1}/${selected.length} từ trang chi tiết...`, progressPercent: 0 });
          await invoke<string>("download_video_offline", {
            url: episode.url,
            fileName: episode.fileName,
            downloadId: task.id,
          }).then((savedPath) => {
            completeOfflineDownload(task.id, savedPath);
          });
          success += 1;
        } catch (error) {
          failOfflineDownload(task.id, error instanceof Error ? error.message : "Tải offline thất bại.");
          failed += 1;
        } finally {
          // Cleanup listener for this download
          const unlistenFn = progressListeners.get(task.id);
          if (unlistenFn) {
            unlistenFn();
            progressListeners.delete(task.id);
          }
        }
      }

      setDownloadMessage(`Hoàn tất tải offline: thành công ${success}, lỗi ${failed}.`);
    } finally {
      // Cleanup any remaining listeners
      progressListeners.forEach((unlisten) => unlisten());
      progressListeners.clear();
      setIsBatchDownloading(false);
    }
  };

  return (
    <section className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-8">
      <div className="cp-panel grid gap-6 p-4 sm:grid-cols-[220px_1fr] sm:p-6">
        <div className="overflow-hidden rounded-xl bg-slate-900 sm:sticky sm:top-24 sm:h-fit">
          {poster ? <img src={poster} alt={movie.name} className="h-full w-full object-cover" /> : <div className="p-4 text-sm text-slate-500">Không có poster</div>}
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="cp-title-page">{decodeUnicode(movie.name || movie.origin_name || movie.original_name || slug)}</h1>
            <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
              <button
                type="button"
                aria-pressed={favorite}
                aria-label={favorite ? "Bỏ yêu thích phim này" : "Thêm phim này vào danh sách yêu thích"}
                onClick={onToggleFavorite}
                className={`cp-btn w-full sm:w-auto ${favorite ? "cp-btn-primary" : "cp-btn-ghost"}`}
              >
                {favorite ? "Đã yêu thích" : "Thêm vào yêu thích"}
              </button>

              {user && watchlists.length > 0 && (
                <>
                  <select
                    value={selectedWatchlistId}
                    onChange={(event) => setSelectedWatchlistId(event.target.value)}
                    className="cp-select min-w-36 flex-1 sm:flex-none"
                    aria-label="Chọn danh sách xem"
                  >
                    {watchlists.map((watchlist) => (
                      <option key={watchlist.id} value={watchlist.id}>{watchlist.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={onAddToWatchlist}
                    className="cp-btn cp-btn-secondary w-full sm:w-auto"
                  >
                    Thêm vào danh sách
                  </button>
                </>
              )}
            </div>
          </div>

          {originTitle && <p className="cp-subtitle mt-1">{originTitle}</p>}

          <div className="mt-3 flex flex-wrap gap-2">
            {movie.year && <span className="cp-chip">Năm {movie.year}</span>}
            {movie.quality && <span className="cp-chip">{decodeUnicode(movie.quality)}</span>}
            {movie.lang && <span className="cp-chip">{decodeUnicode(movie.lang)}</span>}
            {movie.current_episode && <span className="cp-chip">{decodeUnicode(movie.current_episode)}</span>}
          </div>

          {watchlistMessage && <p className="mt-2 inline-flex rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-200">{watchlistMessage}</p>}
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-300">{decodeUnicode(movie.content || "Đang cập nhật mô tả")}</p>

          <div className="mt-4 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
            <p><span className="font-semibold">Đạo diễn:</span> {decodeUnicode(directors.join(", ") || "Đang cập nhật")}</p>
            <div>
              <p className="font-semibold">Diễn viên:</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {actorList.length === 0 && <span>Đang cập nhật</span>}
                {actorList.map((actor) => (
                  <button
                    key={actor}
                    type="button"
                    onClick={() => navigate(`/tim-kiem?keyword=${encodeURIComponent(actor)}&actor=${encodeURIComponent(actor)}`)}
                    className="cp-chip transition hover:border-[#e50914]/60 hover:text-white"
                  >
                    {actor}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="font-semibold">Thể loại:</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {(movie.category || []).length === 0 && <span>Đang cập nhật</span>}
                {(movie.category || []).map((item) => (
                  <Link
                    key={item.slug}
                    to={`/the-loai/${encodeURIComponent(item.slug)}`}
                    className="cp-chip transition hover:border-[#e50914]/60 hover:text-white"
                  >
                    {decodeUnicode(item.name)}
                  </Link>
                ))}
              </div>
            </div>
            <div>
              <p className="font-semibold">Quốc gia:</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {(movie.country || []).length === 0 && <span>Đang cập nhật</span>}
                {(movie.country || []).map((item) => (
                  <Link
                    key={item.slug}
                    to={`/quoc-gia/${encodeURIComponent(item.slug)}`}
                    className="cp-chip transition hover:border-[#e50914]/60 hover:text-white"
                  >
                    {decodeUnicode(item.name)}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="cp-panel p-4 sm:p-6">
        <h2 className="mb-1 text-lg font-semibold text-white">Danh sách tập</h2>
        <p className="mb-3 text-xs text-slate-400">
          Tổng số tập khả dụng: {servers.reduce((total, server) => total + server.items.filter((ep) => ep.link_embed || ep.link_m3u8).length, 0)}
        </p>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSelectAllEpisodes}
            className="cp-btn cp-btn-ghost text-xs"
          >
            Chọn tất cả tập có nguồn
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
        </div>

        {downloadMessage && (
          <p className="mb-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
            {downloadMessage}
          </p>
        )}

        {servers.length === 0 && <p className="text-sm text-slate-400">Chưa có tập phim</p>}

        <div className="space-y-4">
          {servers.map((server, serverIndex) => (
            <div key={`${server.name}-${serverIndex}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{server.name}</p>
              <div className="flex flex-wrap gap-2">
                {server.items.map((episode, index) => {
                  const canPlay = episode.link_embed || episode.link_m3u8;
                  const episodeLabel = decodeUnicode(episode.name || `Tập ${index + 1}`);
                  const episodeKey = `${server.name}__${episode.slug || episodeLabel}__${index}`;
                  if (!canPlay) {
                    return (
                      <span
                        key={`${server.name}-${episode.name}-${index}`}
                        className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 sm:text-sm"
                      >
                        {episodeLabel} (Không có nguồn phát)
                      </span>
                    );
                  }
                  const params = new URLSearchParams({
                    embedUrl: episode.link_embed || "",
                    m3u8Url: episode.link_m3u8 || "",
                    movieSlug: movie.slug,
                    episodeName: episode.name,
                    episodeSlug: episode.slug || "",
                    movieName: movie.name || movie.origin_name || movie.original_name || slug,
                    posterUrl: poster || "",
                    serverName: server.name,
                  });
                  return (
                    <div key={`${server.name}-${episode.name}-${index}`} className="flex items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-xs text-slate-200">
                        <input
                          type="checkbox"
                          checked={selectedEpisodeSet.has(episodeKey)}
                          onChange={() => onToggleEpisodeSelection(episodeKey)}
                          className="h-3.5 w-3.5 accent-[#e50914]"
                        />
                        Chọn
                      </label>
                      <Link
                        className="cp-btn cp-btn-primary text-xs sm:text-sm"
                        to={`/player?${params.toString()}`}
                      >
                        {episodeLabel}
                      </Link>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
