import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useOperationRecoveryStatus } from "../runtime/recovery/operation-recovery";
import { getEpisodeTrackerEntry, useEpisodeTrackerSnapshot } from "../runtime/content/episode-tracker";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { cloudRemoveWatchHistory } from "../services/cloud";
import { syncCloudLibraryWhenStale } from "../services/cloud-sync-scheduler";
import { getContinueWatching, onLibraryUpdated, removeContinueWatching, type ContinueWatchingItem } from "../services/library";
import { HistoryEmptyState } from "./history/HistoryEmptyState";
import { HistoryMovieGroupCard } from "./history/HistoryMovieGroupCard";
import { HistoryPageHeader } from "./history/HistoryPageHeader";
import { formatHistoryDate } from "./history/history-format";
import { useWatchHistorySyncStatus } from "../services/watch-history-sync-status";

const HISTORY_BATCH_SIZE = 6;

interface HistoryMovieGroup {
  movieSlug: string;
  movieName: string;
  posterUrl: string;
  latestUpdatedAt: number;
  latestEpisode: ContinueWatchingItem;
  items: ContinueWatchingItem[];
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
        lastSyncLabel={syncStatus.lastSuccessfulSyncAt && user ? formatHistoryDate(syncStatus.lastSuccessfulSyncAt) : ""}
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
            const isExpanded = expandedMovieSlug === group.movieSlug;
            const visibleHistoryCount = visibleHistoryCounts[group.movieSlug] ?? HISTORY_BATCH_SIZE;

            return (
              <HistoryMovieGroupCard
                key={group.movieSlug}
                group={group}
                index={index}
                isAndroidCompact={Boolean(isAndroidCompact)}
                isExpanded={isExpanded}
                visibleHistoryCount={visibleHistoryCount}
                batchSize={HISTORY_BATCH_SIZE}
                hasNewEpisode={hasNewEpisode}
                latestKnownEpisode={tracker?.lastKnownEpisode}
                onToggleExpanded={() => setExpandedMovieSlug((current) => (current === group.movieSlug ? "" : group.movieSlug))}
                onRemoveHistory={onRemoveHistory}
                onRemoveMovie={() => onRemoveMovieHistory(group)}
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
            );
          })}
        </div>
      )}
    </section>
  );
}
