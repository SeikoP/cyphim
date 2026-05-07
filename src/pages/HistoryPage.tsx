import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useOperationRecoveryStatus } from "../runtime/recovery/operation-recovery";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { decodeUnicode } from "../services/api";
import { cloudRemoveWatchHistory } from "../services/cloud";
import { syncCloudLibraryWhenStale } from "../services/cloud-sync-scheduler";
import { getContinueProgressPercent, getContinueResumeTime, isContinueCompleted } from "../services/continue-progress";
import { getContinueWatching, onLibraryUpdated, removeContinueWatching, type ContinueWatchingItem } from "../services/library";
import { formatEpisodeLabel } from "../services/text";
import { useWatchHistorySyncStatus } from "../services/watch-history-sync-status";
import { HistoryActionBar } from "./history/HistoryActionBar";
import { HistoryBatchControls } from "./history/HistoryBatchControls";
import { HistoryEmptyState } from "./history/HistoryEmptyState";
import { HistoryEpisodeCard } from "./history/HistoryEpisodeCard";
import { HistoryPageHeader } from "./history/HistoryPageHeader";
import { HistoryPoster } from "./history/HistoryPoster";

const HISTORY_BATCH_SIZE = 6;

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

function formatProgressSource(source?: ContinueWatchingItem["progressSource"]): string {
  switch (source) {
    case "native":
      return "Android native";
    case "offline":
      return "Offline";
    case "hls":
      return "HLS";
    case "mpegts":
      return "MPEG-TS";
    case "embed":
      return "Embed";
    case "media":
      return "Media";
    case "estimated":
      return "Ước lượng";
    case "direct":
      return "Trực tiếp";
    default:
      return "";
  }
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
  const [visibleHistoryCounts, setVisibleHistoryCounts] = useState<Record<string, number>>({});

  const groups = useMemo(() => groupHistoryItems(items), [items]);
  const trackingCount = useMemo(
    () => groups.filter((group) => group.items.some((item) => item.currentTime > 0)).length,
    [groups]
  );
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
    setVisibleHistoryCounts((current) => {
      const activeSlugs = new Set(nextItems.map((item) => item.movieSlug));
      return Object.fromEntries(Object.entries(current).filter(([movieSlug]) => activeSlugs.has(movieSlug)));
    });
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

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <HistoryPageHeader
        syncLabel={historySyncBadge.label}
        syncTone={historySyncBadge.tone}
        lastSyncLabel={syncStatus.lastSuccessfulSyncAt && user ? formatDate(syncStatus.lastSuccessfulSyncAt) : ""}
        lastError={user ? syncStatus.lastError ?? "" : ""}
        showStats={!isAndroidCompact}
        movieCount={groups.length}
        episodeCount={items.length}
        trackingCount={trackingCount}
      />

      {groups.length === 0 && <HistoryEmptyState />}

      {groups.length > 0 && (
        <div className="space-y-5">
          {groups.map((group, index) => {
            const tracker = getEpisodeTrackerEntry(group.movieSlug);
            const hasNewEpisode = Boolean(tracker?.hasNewEpisode);
            const latestItem = group.latestEpisode;
            const latestProgress = getContinueProgressPercent(latestItem);
            const latestCompleted = isContinueCompleted(latestItem);
            const isExpanded = expandedMovieSlug === group.movieSlug;
            const posterUrl = group.posterUrl;
            const visibleHistoryCount = visibleHistoryCounts[group.movieSlug] ?? HISTORY_BATCH_SIZE;
            const visibleHistoryItems = group.items.slice(0, visibleHistoryCount);
            const hiddenHistoryCount = Math.max(group.items.length - visibleHistoryItems.length, 0);

            return (
              <article
                key={group.movieSlug}
                className="cp-detail-section cp-reveal overflow-hidden"
                style={{ animationDelay: `${70 + index * 45}ms` }}
              >
                <div className={`grid gap-3 p-4 sm:gap-4 sm:p-5 ${isAndroidCompact ? "grid-cols-[76px_minmax(0,1fr)]" : "grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[96px_minmax(0,1fr)] lg:items-start"}`}>
                  <HistoryPoster
                    src={posterUrl}
                    title={decodeUnicode(group.movieName)}
                    className="aspect-[2/3] self-start sm:row-span-2"
                  />
                  <div className="min-w-0">
                    <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-base font-semibold leading-snug text-white sm:text-lg">{decodeUnicode(group.movieName)}</p>
                        <p className="mt-1 text-[11px] text-slate-400">Cập nhật {formatDate(group.latestUpdatedAt)}</p>
                      </div>
                      <HistoryActionBar
                        latestItem={latestItem}
                        movieSlug={group.movieSlug}
                        completed={latestCompleted}
                        className="sm:pt-0.5"
                        onRemoveMovie={() => onRemoveMovieHistory(group)}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label={`${decodeUnicode(group.movieName)} - mở lịch sử tập đã xem`}
                    onClick={() => setExpandedMovieSlug((current) => (current === group.movieSlug ? "" : group.movieSlug))}
                    className="col-span-2 block w-full rounded-2xl text-left transition hover:bg-white/[0.02] sm:col-span-1 sm:col-start-2"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs sm:gap-2">
                        <span className="cp-chip border-cinema-accentSoft/35 bg-cinema-accent/10 text-[var(--cp-text-strong)]">
                          {formatEpisodeLabel(latestItem.episodeName)}
                        </span>
                        {hasNewEpisode && tracker?.lastKnownEpisode && (
                          <span className="cp-chip border-amber-400/35 bg-amber-500/10 text-amber-200">
                            Tập mới: {formatEpisodeLabel(tracker.lastKnownEpisode)}
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 text-[11px] text-slate-400">
                          <span className="min-w-0 truncate">{latestCompleted ? "Hoàn thành" : `Dừng ở ${formatTime(getContinueResumeTime(latestItem))}`}</span>
                          <span className="font-medium">{latestProgress === null ? "--" : `${Math.floor(latestProgress)}%`}</span>
                          <span>{latestItem.duration > 0 ? formatTime(latestItem.duration) : "--:--"}</span>
                        </div>
                        <div className="cp-history-progress-track h-1 w-full rounded-full">
                          <div className="cp-history-progress-fill h-1 rounded-full" style={{ width: `${latestProgress ?? 0}%` }} />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-xs text-slate-400 sm:gap-2">
                        {group.items.slice(0, 4).map((item, itemIndex) => (
                          <span
                            key={`${group.movieSlug}-${item.episodeName}`}
                            className={`cp-chip ${itemIndex >= 2 ? "hidden sm:inline-flex" : ""}`}
                          >
                            {formatEpisodeLabel(item.episodeName)}
                          </span>
                        ))}
                        {group.items.length > 2 && (
                          <span className="cp-chip sm:hidden">+{group.items.length - 2} tập</span>
                        )}
                        {group.items.length > 4 && (
                          <span className="cp-chip hidden sm:inline-flex">+{group.items.length - 4} tập</span>
                        )}
                      </div>
                    </div>
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-[var(--cp-border)] px-4 py-5 sm:px-5">
                    <div className="grid gap-4">
                      <div className="rounded-3xl border border-white/10 bg-black/20 p-3 sm:p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
                          <div>
                            <p className="text-sm font-semibold text-white">Các tập đã xem</p>
                            <p className="mt-1 text-xs text-slate-500">
                              Sắp theo lần xem gần nhất, chỉ tải thêm khi bạn cần.
                            </p>
                          </div>
                          <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-300">
                            {visibleHistoryItems.length}/{group.items.length} tập
                          </span>
                        </div>
                        <div className="mt-3 max-h-[min(58vh,620px)] overflow-y-auto pr-1">
                          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {visibleHistoryItems.map((item) => {
                            const progress = getContinueProgressPercent(item);
                            const resumeTime = getContinueResumeTime(item);
                            const completed = isContinueCompleted(item);
                            const metadataLabel = [formatProgressSource(item.progressSource), item.qualityWatched, item.subtitleLangUsed]
                              .filter(Boolean)
                              .join(" • ");
                            return (
                              <HistoryEpisodeCard
                                key={`${group.movieSlug}-${item.episodeName}`}
                                item={item}
                                progress={progress}
                                dateLabel={formatDate(item.updatedAt)}
                                statusLabel={completed ? "Hoàn thành" : `${formatTime(resumeTime)} / ${item.duration > 0 ? formatTime(item.duration) : "--:--"}`}
                                metadataLabel={metadataLabel}
                                onRemove={onRemoveHistory}
                              />
                            );
                          })}
                          </div>
                        </div>
                        <HistoryBatchControls
                          hiddenCount={hiddenHistoryCount}
                          visibleCount={visibleHistoryItems.length}
                          batchSize={HISTORY_BATCH_SIZE}
                          onShowMore={() =>
                            setVisibleHistoryCounts((prev) => ({
                              ...prev,
                              [group.movieSlug]: Math.min(
                                (prev[group.movieSlug] ?? HISTORY_BATCH_SIZE) + HISTORY_BATCH_SIZE,
                                group.items.length
                              ),
                            }))
                          }
                          onCollapse={() =>
                            setVisibleHistoryCounts((prev) => ({
                              ...prev,
                              [group.movieSlug]: HISTORY_BATCH_SIZE,
                            }))
                          }
                        />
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
