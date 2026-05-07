import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { buildResumePlayerLink } from "./player-route";
import { useOperationRecoveryStatus } from "../runtime/recovery/operation-recovery";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode, getMovieDetail, getPosterUrl } from "../services/api";
import { cloudRemoveWatchHistory } from "../services/cloud";
import { syncCloudLibraryWhenStale } from "../services/cloud-sync-scheduler";
import { getContinueProgressPercent, getContinueResumeTime, isContinueCompleted } from "../services/continue-progress";
import { getContinueWatching, onLibraryUpdated, removeContinueWatching, type ContinueWatchingItem } from "../services/library";
import { formatEpisodeLabel } from "../services/text";
import { useWatchHistorySyncStatus } from "../services/watch-history-sync-status";
import type { EpisodeItem, MovieDetail } from "../types/movie";

const EPISODES_PER_GROUP = 24;
const DETAIL_REQUEST_TIMEOUT_MS = 12000;

type DetailLoadStatus = "idle" | "loading" | "success" | "error";

interface HistoryDetailState {
  status: DetailLoadStatus;
  detail: MovieDetail | null;
  errorMessage: string;
}

interface HistoryMovieGroup {
  movieSlug: string;
  movieName: string;
  posterUrl: string;
  latestUpdatedAt: number;
  latestEpisode: ContinueWatchingItem;
  items: ContinueWatchingItem[];
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function formatDate(timestamp: number): string {
  if (!timestamp) return "Vừa xong";
  return new Date(timestamp).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function chunkEpisodes<T>(items: T[], chunkSize: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += chunkSize) {
    result.push(items.slice(index, index + chunkSize));
  }
  return result;
}

function createIdleDetailState(): HistoryDetailState {
  return {
    status: "idle",
    detail: null,
    errorMessage: "",
  };
}

async function getMovieDetailWithTimeout(movieSlug: string): Promise<MovieDetail> {
  return await Promise.race([
    getMovieDetail(movieSlug),
    new Promise<MovieDetail>((_, reject) => {
      window.setTimeout(() => {
        reject(new Error("Máy chủ phản hồi quá chậm. Hãy thử lại."));
      }, DETAIL_REQUEST_TIMEOUT_MS);
    }),
  ]);
}

function buildEpisodePlayerLink(input: {
  movieSlug: string;
  movieName: string;
  posterUrl: string;
  thumbUrl?: string;
  originName?: string;
  year?: number;
  currentEpisode?: string;
  episodeCurrent?: string;
  serverName: string;
  episode: EpisodeItem;
  resumeAt?: number;
  completed?: boolean;
}): string {
  const params = new URLSearchParams({
    movieSlug: input.movieSlug,
    movieName: input.movieName,
    posterUrl: input.posterUrl,
    episodeName: input.episode.name,
    episodeSlug: input.episode.slug || "",
    serverName: input.serverName,
  });

  if (input.thumbUrl) {
    params.set("thumbUrl", input.thumbUrl);
  }
  if (input.originName) {
    params.set("originName", input.originName);
  }
  if (typeof input.year === "number" && Number.isFinite(input.year)) {
    params.set("year", String(input.year));
  }
  if (input.currentEpisode) {
    params.set("currentEpisode", input.currentEpisode);
  }
  if (input.episodeCurrent) {
    params.set("episodeCurrent", input.episodeCurrent);
  }

  if (input.episode.link_embed) {
    params.set("embedUrl", input.episode.link_embed);
  }
  if (input.episode.link_m3u8) {
    params.set("m3u8Url", input.episode.link_m3u8);
  }
  if (typeof input.resumeAt === "number" && input.resumeAt > 0) {
    params.set("resumeAt", String(input.resumeAt));
    params.set("resumeMode", "force");
  }
  if (input.completed) {
    params.set("completed", "1");
    params.set("resumeAt", "0");
    params.delete("resumeMode");
  }

  return `/player?${params.toString()}`;
}

function normalizeEpisodeIndex(name: string): number | null {
  const match = decodeUnicode(name).match(/(\d+)/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function groupHistoryItems(items: ContinueWatchingItem[]): HistoryMovieGroup[] {
  const map = new Map<string, HistoryMovieGroup>();

  for (const item of items) {
    const existing = map.get(item.movieSlug);
    if (!existing) {
      map.set(item.movieSlug, {
        movieSlug: item.movieSlug,
        movieName: item.movieName,
        posterUrl: item.posterUrl,
        latestUpdatedAt: item.updatedAt,
        latestEpisode: item,
        items: [item],
      });
      continue;
    }

    existing.items.push(item);
    if (item.updatedAt > existing.latestUpdatedAt) {
      existing.latestUpdatedAt = item.updatedAt;
      existing.latestEpisode = item;
    }
    if (!existing.posterUrl && item.posterUrl) {
      existing.posterUrl = item.posterUrl;
    }
  }

  return Array.from(map.values())
    .map((group) => ({
      ...group,
      items: group.items.sort((a, b) => b.updatedAt - a.updatedAt),
    }))
    .sort((a, b) => b.latestUpdatedAt - a.latestUpdatedAt);
}

export function HistoryPage() {
  useEpisodeTrackerSnapshot();
  const { user } = useAuth();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";
  const syncStatus = useWatchHistorySyncStatus();
  const recoveryState = useOperationRecoveryStatus().find((item) => item.operation === "cloud-sync");
  const [items, setItems] = useState<ContinueWatchingItem[]>([]);
  const [expandedMovieSlug, setExpandedMovieSlug] = useState("");
  const [detailStates, setDetailStates] = useState<Record<string, HistoryDetailState>>({});
  const [episodeGroupIndexes, setEpisodeGroupIndexes] = useState<Record<string, number>>({});

  const groups = useMemo(() => groupHistoryItems(items), [items]);
  const isAndroidCloudAuthoritative = Boolean(isAndroidCompact && user && runtimeStatus?.config.cloudEnabled);
  const hasStableCloudHistory = Boolean(user && syncStatus.lastSuccessfulSyncAt && syncStatus.phase !== "error");
  const historySyncBadge = !user
    ? {
        label: "Chỉ lưu trên thiết bị này",
        tone: "neutral",
      }
    : syncStatus.phase === "error"
      ? {
          label: "Lỗi đồng bộ lịch sử",
          tone: "danger",
        }
      : syncStatus.pendingCount > 0 && !hasStableCloudHistory
        ? {
            label: `${syncStatus.pendingCount} mục chờ ghi DB`,
            tone: "active",
          }
        : recoveryState?.failures
          ? {
              label: isAndroidCompact ? "Cache thiết bị" : "Cloud suy giảm",
              tone: "danger",
            }
          : {
              label: isAndroidCloudAuthoritative ? "Cloud là nguồn chính" : "Đã đồng bộ",
              tone: "success",
            };

  const load = useCallback(() => {
    const nextItems = getContinueWatching();
    setItems(nextItems);
    setExpandedMovieSlug((current) =>
      current && nextItems.some((item) => item.movieSlug === current) ? current : ""
    );
  }, []);

  const syncAndLoad = useCallback(() => {
    syncCloudLibraryWhenStale({ includeUserSettings: false }).then(load).catch(load);
  }, [load]);

  const onRemoveHistory = (item: ContinueWatchingItem) => {
    removeContinueWatching(item.movieSlug, item.episodeName, item.episodeSlug);
    load();
    cloudRemoveWatchHistory(item.movieSlug, item.episodeName, item.episodeSlug).catch(() => {
      // Không chặn UX nếu cloud lỗi.
    });
  };

  const onRemoveMovieHistory = (group: HistoryMovieGroup) => {
    group.items.forEach((item) => {
      removeContinueWatching(item.movieSlug, item.episodeName, item.episodeSlug);
    });
    load();
    Promise.allSettled(
      group.items.map((item) => cloudRemoveWatchHistory(item.movieSlug, item.episodeName, item.episodeSlug))
    ).catch(() => {
      // Không chặn UX nếu cloud lỗi.
    });
  };

  useEffect(() => {
    load();
    syncCloudLibraryWhenStale({ includeUserSettings: false }).then(load).catch(() => {
      // Không chặn lịch sử xem nếu cloud sync nền lỗi tạm thời.
    });
    return onLibraryUpdated(load);
  }, [load]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncAndLoad();
      }
    };

    window.addEventListener("focus", syncAndLoad);
    window.addEventListener("pageshow", syncAndLoad);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", syncAndLoad);
      window.removeEventListener("pageshow", syncAndLoad);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [syncAndLoad]);

  const requestMovieDetail = useCallback((movieSlug: string, force = false) => {
    if (!movieSlug) return;

    let shouldFetch = false;
    setDetailStates((prev) => {
      const current = prev[movieSlug] ?? createIdleDetailState();
      if (!force && (current.status === "loading" || current.status === "success")) {
        return prev;
      }

      shouldFetch = true;
      return {
        ...prev,
        [movieSlug]: {
          status: "loading",
          detail: current.detail,
          errorMessage: "",
        },
      };
    });

    if (!shouldFetch) return;

    void getMovieDetailWithTimeout(movieSlug)
      .then((detail) => {
        setDetailStates((prev) => ({
          ...prev,
          [movieSlug]: {
            status: "success",
            detail,
            errorMessage: "",
          },
        }));
      })
      .catch((error) => {
        setDetailStates((prev) => ({
          ...prev,
          [movieSlug]: {
            status: "error",
            detail: prev[movieSlug]?.detail ?? null,
            errorMessage: error instanceof Error ? error.message : "Không tải được danh sách tập từ server.",
          },
        }));
      });
  }, []);

  useEffect(() => {
    if (!expandedMovieSlug) return;
    requestMovieDetail(expandedMovieSlug);
  }, [expandedMovieSlug, requestMovieDetail]);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-detail-section cp-reveal mb-6 p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="cp-eyebrow">Theo dõi tiến trình</p>
            <h1 className="cp-title-page">Lịch sử xem</h1>
            <p className="cp-subtitle mt-1">Mỗi bộ phim là một hồ sơ riêng để xem tiếp, nhảy sang tập kế hoặc chọn lại đúng tập bạn muốn.</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className={`cp-history-sync-badge cp-history-sync-badge--${historySyncBadge.tone}`}>
                {historySyncBadge.label}
              </span>
              {syncStatus.lastSuccessfulSyncAt && user && (
                <span className="text-[11px] text-slate-500">
                  Lần gần nhất {formatDate(syncStatus.lastSuccessfulSyncAt)}
                </span>
              )}
              {syncStatus.lastError && user && (
                <span className="text-[11px] text-red-300">
                  {syncStatus.lastError}
                </span>
              )}
            </div>
          </div>
          {!isAndroidCompact && (
          <div className="cp-stat-grid w-full sm:w-auto sm:min-w-[360px]">
            <article className="cp-stat-card">
              <p className="cp-stat-label">Bộ phim</p>
              <p className="cp-stat-value">{groups.length}</p>
            </article>
            <article className="cp-stat-card">
              <p className="cp-stat-label">Tập đã lưu</p>
              <p className="cp-stat-value">{items.length}</p>
            </article>
            <article className="cp-stat-card">
              <p className="cp-stat-label">Đang theo dõi</p>
              <p className="cp-stat-value">{groups.filter((group) => group.items.some((item) => item.currentTime > 0)).length}</p>
            </article>
          </div>
          )}
        </div>
      </div>

      {groups.length === 0 && (
        <div className="cp-panel cp-reveal flex flex-col items-center gap-3 px-5 py-14 text-center" style={{ animationDelay: "80ms" }}>
          <span className="text-4xl" aria-hidden="true">📭</span>
          <p className="text-sm font-semibold text-white">Chưa có lịch sử xem</p>
          <p className="cp-subtitle max-w-xs">Hãy mở một tập phim để bắt đầu lưu tiến trình tự động.</p>
        </div>
      )}

      {groups.length > 0 && (
        <div className="space-y-5">
          {groups.map((group, index) => {
            const tracker = getEpisodeTrackerEntry(group.movieSlug);
            const hasNewEpisode = Boolean(tracker?.hasNewEpisode);
            const latestItem = group.latestEpisode;
            const latestProgress = getContinueProgressPercent(latestItem);
            const latestCompleted = isContinueCompleted(latestItem);
            const isExpanded = expandedMovieSlug === group.movieSlug;
            const detailState = detailStates[group.movieSlug] ?? createIdleDetailState();
            const detail = detailState.detail;
            const posterUrl = group.posterUrl || getPosterUrl(detail?.movie || { slug: group.movieSlug, name: group.movieName });

            const watchedMap = new Map(group.items.map((item) => [`${item.episodeSlug || item.episodeName}`, item]));
            const flattenedEpisodes = detail
              ? detail.episodes.flatMap((server, serverIndex) => {
                  const items = Array.isArray(server.items)
                    ? server.items
                    : Array.isArray(server.server_data)
                      ? server.server_data
                      : [];
                  return items.map((episode, episodeIndex) => ({
                    serverName: decodeUnicode(server.server_name || `Server ${serverIndex + 1}`),
                    episode,
                    episodeIndex,
                  }));
                })
              : [];

            const latestEpisodeNumber = normalizeEpisodeIndex(latestItem.episodeName);
            const nextEpisode = flattenedEpisodes.find(({ episode }) => {
              const nextNumber = normalizeEpisodeIndex(episode.name);
              if (latestEpisodeNumber !== null && nextNumber !== null) {
                return nextNumber === latestEpisodeNumber + 1;
              }
              return episode.slug && episode.slug !== latestItem.episodeSlug && !watchedMap.has(episode.slug);
            });

            return (
              <article
                key={group.movieSlug}
                className="cp-detail-section cp-reveal overflow-hidden"
                style={{ animationDelay: `${70 + index * 45}ms` }}
              >
                <button
                  type="button"
                  onClick={() => setExpandedMovieSlug((current) => (current === group.movieSlug ? "" : group.movieSlug))}
                  className="block w-full text-left transition hover:bg-white/[0.02]"
                >
                  <div className={`grid gap-3 p-4 sm:p-4 ${isAndroidCompact ? "grid-cols-[84px_minmax(0,1fr)]" : "grid-cols-[92px_minmax(0,1fr)] xl:grid-cols-[92px_minmax(0,1fr)] xl:items-center"}`}>
                    <div className="cp-movie-card-poster aspect-[3/4] overflow-hidden self-start">
                      {posterUrl ? (
                        <img src={posterUrl} alt={group.movieName} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full min-h-28 items-center justify-center text-xs text-slate-500">Không có ảnh</div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="line-clamp-2 text-lg font-semibold text-white">{decodeUnicode(group.movieName)}</p>
                          <p className="mt-1 text-[11px] text-slate-400">Cập nhật: {formatDate(group.latestUpdatedAt)}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="cp-chip">{group.items.length} tập</span>
                          <span className="cp-chip">{isExpanded ? "Thu gọn" : "Mở chi tiết"}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="cp-chip border-cinema-accentSoft/35 bg-cinema-accent/10 text-[var(--cp-text-strong)]">
                          {formatEpisodeLabel(latestItem.episodeName)}
                        </span>
                        {hasNewEpisode && tracker?.lastKnownEpisode && (
                          <span className="cp-chip border-amber-400/35 bg-amber-500/10 text-amber-200">
                            Tập mới: {formatEpisodeLabel(tracker.lastKnownEpisode)}
                          </span>
                        )}
                        <span className="text-[11px] text-slate-400">
                          {latestCompleted ? "Hoàn thành" : `Resume ${formatTime(getContinueResumeTime(latestItem))}`}
                        </span>
                      </div>

                      <div>
                        <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                          <span>{latestCompleted ? "Hoàn thành" : `Dừng ở ${formatTime(getContinueResumeTime(latestItem))}`}</span>
                          <span className="font-medium">{latestProgress === null ? "--" : `${Math.floor(latestProgress)}%`}</span>
                          <span>{latestItem.duration > 0 ? formatTime(latestItem.duration) : "--:--"}</span>
                        </div>
                        <div className="cp-progress-track h-1.5 w-full rounded-full">
                          <div className="cp-progress-fill h-1.5 rounded-full" style={{ width: `${latestProgress ?? 0}%` }} />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                        {group.items.slice(0, isAndroidCompact ? 2 : 4).map((item) => (
                          <span key={`${group.movieSlug}-${item.episodeName}`} className="cp-chip">
                            {formatEpisodeLabel(item.episodeName)}
                          </span>
                        ))}
                        {group.items.length > (isAndroidCompact ? 2 : 4) && <span className="cp-chip">+{group.items.length - (isAndroidCompact ? 2 : 4)} tập</span>}
                      </div>
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-[var(--cp-border)] px-4 py-5 sm:px-5">
                    <div className="flex flex-wrap gap-2">
                      <Link to={buildResumePlayerLink(latestItem)} className="cp-btn cp-btn-primary text-xs">
                        {latestCompleted ? "Xem lại" : "Xem tiếp"} {formatEpisodeLabel(latestItem.episodeName)}
                      </Link>
                      {nextEpisode && (
                        <Link
                          to={buildEpisodePlayerLink({
                            movieSlug: group.movieSlug,
                            movieName: group.movieName,
                            posterUrl,
                            thumbUrl: group.latestEpisode.thumbUrl,
                            originName: group.latestEpisode.originName,
                            year: group.latestEpisode.year,
                            currentEpisode: group.latestEpisode.currentEpisode,
                            episodeCurrent: group.latestEpisode.episodeCurrent,
                            serverName: nextEpisode.serverName,
                            episode: nextEpisode.episode,
                          })}
                          className="cp-btn cp-btn-secondary text-xs"
                        >
                          Xem tập tiếp theo: {formatEpisodeLabel(nextEpisode.episode.name)}
                        </Link>
                      )}
                      <Link to={`/phim/${encodeURIComponent(group.movieSlug)}`} className="cp-btn cp-btn-ghost text-xs">
                        Mở trang chi tiết phim
                      </Link>
                      <button
                        type="button"
                        onClick={() => onRemoveMovieHistory(group)}
                        className="cp-btn cp-btn-ghost text-xs"
                      >
                        Xóa toàn bộ lịch sử phim này
                      </button>
                    </div>

                    <div className={`mt-5 grid gap-5 ${isAndroidCompact ? "xl:grid-cols-1" : "xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]"}`}>
                      <div>
                        <p className="text-sm font-semibold text-white">Các tập đã xem</p>
                        <div className="mt-3 space-y-3">
                        {group.items.map((item) => {
                          const progress = getContinueProgressPercent(item);
                          const resumeTime = getContinueResumeTime(item);
                          const completed = isContinueCompleted(item);
                          return (
                            <div key={`${group.movieSlug}-${item.episodeName}`} className="rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-3">
                              <div className="flex items-center justify-between gap-2">
                                <Link to={buildResumePlayerLink(item)} className="text-sm font-medium text-white hover:text-cinema-accent">
                                  {formatEpisodeLabel(item.episodeName)}
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => onRemoveHistory(item)}
                                  className="text-[11px] text-slate-400 transition hover:text-white"
                                >
                                  Xóa
                                </button>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-400">{formatDate(item.updatedAt)}</p>
                              <p className="mt-2 text-[11px] text-slate-500">
                                {completed ? "Hoàn thành" : `${formatTime(resumeTime)} / ${item.duration > 0 ? formatTime(item.duration) : "--:--"}`}
                              </p>
                              <div className="cp-progress-track mt-2 h-1.5 w-full rounded-full">
                                <div className="cp-progress-fill h-1.5 rounded-full" style={{ width: `${progress ?? 0}%` }} />
                              </div>
                            </div>
                          );
                        })}
                        </div>
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-white">Chọn tập muốn xem</p>
                          {detailState.status === "error" && (
                            <button
                              type="button"
                              onClick={() => requestMovieDetail(group.movieSlug, true)}
                              className="cp-chip border text-xs transition hover:border-white/30 hover:text-white"
                            >
                              Thử lại
                            </button>
                          )}
                        </div>

                        {detailState.status === "loading" && (
                          <div className="mt-3 space-y-3">
                            <div className="rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-3">
                              <div className="h-3 w-28 rounded-full bg-white/10" />
                              <div className="mt-3 flex flex-wrap gap-2">
                                {Array.from({ length: isAndroidCompact ? 4 : 6 }).map((_, skeletonIndex) => (
                                  <span
                                    key={`${group.movieSlug}-episode-loading-${skeletonIndex}`}
                                    className="inline-flex h-9 w-20 rounded-xl bg-white/8"
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {detailState.status === "error" && (
                          <div className="mt-3 rounded-[1.2rem] border border-rose-500/20 bg-rose-500/10 p-3">
                            <p className="text-sm font-medium text-rose-100">Chưa tải được danh sách tập từ server.</p>
                            <p className="mt-1 text-xs text-rose-200/85">{detailState.errorMessage || "Hãy thử lại sau ít phút."}</p>
                          </div>
                        )}

                        {detailState.status === "success" && detail && detail.episodes.length === 0 && (
                          <div className="mt-3 rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-3">
                            <p className="text-sm font-medium text-white">Phim này hiện chưa có danh sách tập.</p>
                            <p className="mt-1 text-xs text-slate-400">Bạn vẫn có thể xem tiếp tập gần nhất từ lịch sử bên trái.</p>
                          </div>
                        )}

                        {detail?.episodes.map((server, serverIndex) => {
                        const serverItems = Array.isArray(server.items)
                          ? server.items
                          : Array.isArray(server.server_data)
                            ? server.server_data
                            : [];
                        const groupsByServer = chunkEpisodes(serverItems, EPISODES_PER_GROUP);
                        const stateKey = `${group.movieSlug}__${server.server_name || serverIndex}`;
                        const activeGroupIndex = Math.min(
                          episodeGroupIndexes[stateKey] ?? 0,
                          Math.max(groupsByServer.length - 1, 0)
                        );
                        const visibleEpisodes = groupsByServer[activeGroupIndex] || [];
                        const serverName = decodeUnicode(server.server_name || `Server ${serverIndex + 1}`);

                        if (serverItems.length === 0) {
                          return null;
                        }

                        return (
                          <div key={`${group.movieSlug}-${serverName}-${serverIndex}`} className="mt-3 rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-3">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{serverName}</p>
                              {groupsByServer.length > 1 && (
                                <div className="flex flex-wrap gap-2">
                                  {groupsByServer.map((episodeGroup, groupIndex) => {
                                    const firstLabel = formatEpisodeLabel(episodeGroup[0]?.name || `${groupIndex * EPISODES_PER_GROUP + 1}`);
                                    const lastLabel = formatEpisodeLabel(
                                      episodeGroup[episodeGroup.length - 1]?.name || `${groupIndex * EPISODES_PER_GROUP + episodeGroup.length}`
                                    );
                                    const isActive = groupIndex === activeGroupIndex;

                                    return (
                                      <button
                                        key={`${stateKey}-group-${groupIndex}`}
                                        type="button"
                                        onClick={() =>
                                          setEpisodeGroupIndexes((prev) => ({
                                            ...prev,
                                            [stateKey]: groupIndex,
                                          }))
                                        }
                                        className={`cp-chip border text-xs transition ${isActive ? "border-cinema-accent/60 bg-cinema-accent/15 text-white" : "hover:border-white/30 hover:text-white"}`}
                                      >
                                        {firstLabel === lastLabel ? firstLabel : `${firstLabel} - ${lastLabel}`}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {visibleEpisodes.map((episode, episodeIndex) => {
                                const canPlay = Boolean(episode.link_embed || episode.link_m3u8);
                                const watchedItem = group.items.find(
                                  (item) =>
                                    item.episodeSlug === episode.slug ||
                                    decodeUnicode(item.episodeName) === decodeUnicode(episode.name)
                                );

                                if (!canPlay) {
                                  return (
                                    <span key={`${serverName}-${episode.name}-${episodeIndex}`} className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 sm:text-sm">
                                      {formatEpisodeLabel(episode.name)} (Không có nguồn phát)
                                    </span>
                                  );
                                }

                                return (
                                  <Link
                                    key={`${serverName}-${episode.name}-${episodeIndex}`}
                                    to={buildEpisodePlayerLink({
                                      movieSlug: group.movieSlug,
                                      movieName: group.movieName,
                                      posterUrl,
                                      thumbUrl: group.latestEpisode.thumbUrl,
                                      originName: group.latestEpisode.originName,
                                      year: group.latestEpisode.year,
                                      currentEpisode: group.latestEpisode.currentEpisode,
                                      episodeCurrent: group.latestEpisode.episodeCurrent,
                                      serverName,
                                      episode,
                                      resumeAt: watchedItem?.resumeTime ?? watchedItem?.currentTime,
                                      completed: watchedItem ? isContinueCompleted(watchedItem) : false,
                                    })}
                                    className={`cp-btn text-xs sm:text-sm ${watchedItem ? "cp-btn-primary" : "cp-btn-ghost"}`}
                                  >
                                    {formatEpisodeLabel(episode.name)}
                                    {watchedItem ? isContinueCompleted(watchedItem) ? " • Hoàn thành" : ` • ${formatTime(watchedItem.resumeTime ?? watchedItem.currentTime)}` : ""}
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                        {detailState.status === "success" && detail && detail.episodes.length > 0 && flattenedEpisodes.length === 0 && (
                          <div className="mt-3 rounded-[1.2rem] border border-white/10 bg-white/[0.04] p-3 text-sm text-slate-400">
                            Máy chủ hiện chưa trả về tập có thể phát.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
