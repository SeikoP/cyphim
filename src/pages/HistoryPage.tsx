import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { UI_CLASSNAMES } from "../lib/ui-config";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { decodeUnicode, getMovieDetail, getPosterUrl } from "../services/api";
import { cloudRemoveWatchHistory } from "../services/cloud";
import { getContinueWatching, onLibraryUpdated, removeContinueWatching, type ContinueWatchingItem } from "../services/library";
import type { EpisodeItem, MovieDetail } from "../types/movie";

const EPISODES_PER_GROUP = 24;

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

function buildResumePlayerLink(item: ContinueWatchingItem): string {
  const params = new URLSearchParams({
    movieSlug: item.movieSlug,
    episodeName: item.episodeName,
    episodeSlug: item.episodeSlug || "",
    movieName: item.movieName,
    posterUrl: item.posterUrl,
    resumeAt: String(item.currentTime),
  });

  if (item.embedUrl) {
    params.set("embedUrl", item.embedUrl);
  }
  if (item.m3u8Url) {
    params.set("m3u8Url", item.m3u8Url);
  }

  return `/player?${params.toString()}`;
}

function buildEpisodePlayerLink(input: {
  movieSlug: string;
  movieName: string;
  posterUrl: string;
  serverName: string;
  episode: EpisodeItem;
  resumeAt?: number;
}): string {
  const params = new URLSearchParams({
    movieSlug: input.movieSlug,
    movieName: input.movieName,
    posterUrl: input.posterUrl,
    episodeName: input.episode.name,
    episodeSlug: input.episode.slug || "",
    serverName: input.serverName,
  });

  if (input.episode.link_embed) {
    params.set("embedUrl", input.episode.link_embed);
  }
  if (input.episode.link_m3u8) {
    params.set("m3u8Url", input.episode.link_m3u8);
  }
  if (typeof input.resumeAt === "number" && input.resumeAt > 0) {
    params.set("resumeAt", String(input.resumeAt));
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
  const [items, setItems] = useState<ContinueWatchingItem[]>([]);
  const [expandedMovieSlug, setExpandedMovieSlug] = useState("");
  const [detailMap, setDetailMap] = useState<Record<string, MovieDetail | null>>({});
  const [detailLoadingMap, setDetailLoadingMap] = useState<Record<string, boolean>>({});
  const [detailErrorMap, setDetailErrorMap] = useState<Record<string, string>>({});
  const [episodeGroupIndexes, setEpisodeGroupIndexes] = useState<Record<string, number>>({});

  const groups = useMemo(() => groupHistoryItems(items), [items]);

  const onRemoveHistory = (movieSlug: string, episodeName: string) => {
    removeContinueWatching(movieSlug, episodeName);
    cloudRemoveWatchHistory(movieSlug, episodeName).catch(() => {
      // Không chặn UX nếu cloud lỗi.
    });
  };

  const onRemoveMovieHistory = (group: HistoryMovieGroup) => {
    group.items.forEach((item) => {
      removeContinueWatching(item.movieSlug, item.episodeName);
    });
    Promise.allSettled(
      group.items.map((item) => cloudRemoveWatchHistory(item.movieSlug, item.episodeName))
    ).catch(() => {
      // Không chặn UX nếu cloud lỗi.
    });
  };

  const load = () => {
    const nextItems = getContinueWatching();
    setItems(nextItems);
    setExpandedMovieSlug((current) =>
      current && nextItems.some((item) => item.movieSlug === current) ? current : ""
    );
  };

  useEffect(() => {
    load();
    return onLibraryUpdated(load);
  }, []);

  useEffect(() => {
    if (!expandedMovieSlug || detailMap[expandedMovieSlug] || detailLoadingMap[expandedMovieSlug]) {
      return;
    }

    let cancelled = false;
    setDetailLoadingMap((prev) => ({ ...prev, [expandedMovieSlug]: true }));
    setDetailErrorMap((prev) => ({ ...prev, [expandedMovieSlug]: "" }));

    getMovieDetail(expandedMovieSlug)
      .then((detail) => {
        if (cancelled) return;
        setDetailMap((prev) => ({ ...prev, [expandedMovieSlug]: detail }));
      })
      .catch((error) => {
        if (cancelled) return;
        setDetailErrorMap((prev) => ({
          ...prev,
          [expandedMovieSlug]: error instanceof Error ? error.message : "Không tải được chi tiết phim.",
        }));
      })
      .finally(() => {
        if (cancelled) return;
        setDetailLoadingMap((prev) => ({ ...prev, [expandedMovieSlug]: false }));
      });

    return () => {
      cancelled = true;
    };
  }, [detailLoadingMap, detailMap, expandedMovieSlug]);

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className={`cp-reveal mb-6 p-4 sm:p-5 ${UI_CLASSNAMES.sectionPanel}`}>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="cp-title-page">Lịch sử xem</h1>
            <p className="cp-subtitle mt-1">Lịch sử giờ được gom theo từng bộ phim để xem tiếp, mở tập tiếp theo hoặc chọn lại tập bạn muốn.</p>
          </div>
          <span className="cp-chip">
            {groups.length} bộ phim
          </span>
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
        <div className="space-y-4">
          {groups.map((group, index) => {
            const tracker = getEpisodeTrackerEntry(group.movieSlug);
            const hasNewEpisode = Boolean(tracker?.hasNewEpisode);
            const latestItem = group.latestEpisode;
            const latestProgress = latestItem.duration > 0
              ? Math.min(100, Math.max(0, (latestItem.currentTime / latestItem.duration) * 100))
              : 0;
            const isExpanded = expandedMovieSlug === group.movieSlug;
            const detail = detailMap[group.movieSlug];
            const detailLoading = detailLoadingMap[group.movieSlug];
            const detailError = detailErrorMap[group.movieSlug];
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
                className="cp-panel cp-reveal overflow-hidden"
                style={{ animationDelay: `${70 + index * 45}ms` }}
              >
                <div className="relative">
                  <div className="pointer-events-none absolute inset-x-4 top-4 h-[calc(100%-1.5rem)] rounded-[1.6rem] border border-white/5 bg-white/[0.025]" aria-hidden="true" />
                  <div className="pointer-events-none absolute inset-x-6 top-6 h-[calc(100%-2rem)] rounded-[1.4rem] border border-white/5 bg-white/[0.02]" aria-hidden="true" />

                  <button
                    type="button"
                    onClick={() => setExpandedMovieSlug((current) => (current === group.movieSlug ? "" : group.movieSlug))}
                    className="relative z-[1] block w-full text-left transition hover:bg-white/[0.02]"
                  >
                    <div className="grid gap-4 p-4 sm:grid-cols-[140px_1fr] sm:p-5">
                      <div className={`overflow-hidden rounded-[1.2rem] ${UI_CLASSNAMES.mediaFrame}`}>
                        {posterUrl ? (
                          <img src={posterUrl} alt={group.movieName} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full min-h-44 items-center justify-center text-xs text-slate-500">Không có ảnh</div>
                        )}
                      </div>

                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="line-clamp-2 text-lg font-semibold text-white">{decodeUnicode(group.movieName)}</p>
                            <p className="mt-1 text-xs text-slate-400">
                              Cập nhật gần nhất: {formatDate(group.latestUpdatedAt)}
                            </p>
                          </div>
                          <span className="cp-chip">{group.items.length} tập đã xem</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded bg-cinema-accent/20 px-2 py-0.5 text-xs font-medium text-cinema-accent">
                            Đang dở: {decodeUnicode(latestItem.episodeName)}
                          </span>
                          {hasNewEpisode && tracker?.lastKnownEpisode && (
                            <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-300">
                              Tập mới: {decodeUnicode(tracker.lastKnownEpisode)}
                            </span>
                          )}
                          {latestProgress >= 95 && (
                            <span className="rounded bg-green-500/20 px-2 py-0.5 text-xs font-medium text-green-400">
                              ✓ Đã xem xong tập gần nhất
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
                            <span>Dừng ở {formatTime(latestItem.currentTime)}</span>
                            <span className="font-medium">{Math.floor(latestProgress)}%</span>
                            <span>{latestItem.duration > 0 ? formatTime(latestItem.duration) : "--:--"}</span>
                          </div>
                          <div className={`h-1.5 w-full rounded ${UI_CLASSNAMES.progressTrack}`}>
                            <div className={`h-1.5 rounded ${UI_CLASSNAMES.progressFill}`} style={{ width: `${latestProgress}%` }} />
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                          {group.items.slice(0, 6).map((item) => (
                            <span key={`${group.movieSlug}-${item.episodeName}`} className="cp-chip">
                              {decodeUnicode(item.episodeName)}
                            </span>
                          ))}
                          {group.items.length > 6 && <span className="cp-chip">+{group.items.length - 6} tập</span>}
                        </div>
                      </div>
                    </div>
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-[var(--cp-border)] px-4 py-4 sm:px-5">
                    <div className="flex flex-wrap gap-2">
                      <Link to={buildResumePlayerLink(latestItem)} className="cp-btn cp-btn-primary text-xs">
                        Xem tiếp {decodeUnicode(latestItem.episodeName)}
                      </Link>
                      {nextEpisode && (
                        <Link
                          to={buildEpisodePlayerLink({
                            movieSlug: group.movieSlug,
                            movieName: group.movieName,
                            posterUrl,
                            serverName: nextEpisode.serverName,
                            episode: nextEpisode.episode,
                          })}
                          className="cp-btn cp-btn-secondary text-xs"
                        >
                          Xem tập tiếp theo: {decodeUnicode(nextEpisode.episode.name)}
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

                    <div className="mt-4">
                      <p className="text-sm font-semibold text-white">Các tập đã xem</p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {group.items.map((item) => {
                          const progress = item.duration > 0 ? Math.min(100, Math.max(0, (item.currentTime / item.duration) * 100)) : 0;
                          return (
                            <div key={`${group.movieSlug}-${item.episodeName}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                              <div className="flex items-center justify-between gap-2">
                                <Link to={buildResumePlayerLink(item)} className="text-sm font-medium text-white hover:text-cinema-accent">
                                  {decodeUnicode(item.episodeName)}
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => onRemoveHistory(item.movieSlug, item.episodeName)}
                                  className="text-[11px] text-slate-400 transition hover:text-white"
                                >
                                  Xóa
                                </button>
                              </div>
                              <p className="mt-1 text-[11px] text-slate-400">{formatDate(item.updatedAt)}</p>
                              <p className="mt-2 text-[11px] text-slate-500">
                                {formatTime(item.currentTime)} / {item.duration > 0 ? formatTime(item.duration) : "--:--"}
                              </p>
                              <div className={`mt-2 h-1.5 w-full rounded ${UI_CLASSNAMES.progressTrack}`}>
                                <div className={`h-1.5 rounded ${UI_CLASSNAMES.progressFill}`} style={{ width: `${progress}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-5">
                      <p className="text-sm font-semibold text-white">Chọn tập muốn xem</p>
                      {detailLoading && <p className="mt-2 text-sm text-slate-400">Đang tải danh sách tập...</p>}
                      {detailError && <p className="mt-2 text-sm text-rose-300">{detailError}</p>}
                      {detail && detail.episodes.length === 0 && (
                        <p className="mt-2 text-sm text-slate-400">Phim này hiện chưa có danh sách tập.</p>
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
                          <div key={`${group.movieSlug}-${serverName}-${serverIndex}`} className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{serverName}</p>
                              {groupsByServer.length > 1 && (
                                <div className="flex flex-wrap gap-2">
                                  {groupsByServer.map((episodeGroup, groupIndex) => {
                                    const firstLabel = decodeUnicode(episodeGroup[0]?.name || `${groupIndex * EPISODES_PER_GROUP + 1}`);
                                    const lastLabel = decodeUnicode(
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
                                        className={`cp-chip border text-xs transition ${isActive ? "border-[#e50914]/60 bg-[#e50914]/15 text-white" : "hover:border-white/30 hover:text-white"}`}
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
                                      {decodeUnicode(episode.name)} (Không có nguồn phát)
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
                                      serverName,
                                      episode,
                                      resumeAt: watchedItem?.currentTime,
                                    })}
                                    className={`cp-btn text-xs sm:text-sm ${watchedItem ? "cp-btn-primary" : "cp-btn-ghost"}`}
                                  >
                                    {decodeUnicode(episode.name)}
                                    {watchedItem ? ` • ${formatTime(watchedItem.currentTime)}` : ""}
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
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
