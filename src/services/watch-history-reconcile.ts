import {
  resolveContinueEpisodeKey,
  type ContinueWatchingItem,
} from "./library";

export interface WatchCheckpointCompareOptions {
  allowProgressReset?: boolean;
}

function watchHistoryKey(
  item: Pick<ContinueWatchingItem, "movieSlug" | "canonicalMovieKey" | "episodeName" | "episodeSlug" | "episodeKey">,
): string {
  return `${item.canonicalMovieKey || item.movieSlug}__${item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)}`;
}

function watchHistorySlugKey(
  item: Pick<ContinueWatchingItem, "movieSlug" | "episodeName" | "episodeSlug" | "episodeKey">,
): string {
  return `${item.movieSlug}__${item.episodeKey || resolveContinueEpisodeKey(item.episodeName, item.episodeSlug)}`;
}

function getWatchCheckpoint(item: Pick<ContinueWatchingItem, "currentTime" | "resumeTime">): number {
  return Math.max(item.resumeTime ?? 0, item.currentTime);
}

function getWatchMutationTime(
  item: Pick<ContinueWatchingItem, "updatedAt" | "lastCheckpointAt" | "deletedAt">,
): number {
  return Math.max(item.deletedAt ?? 0, item.lastCheckpointAt ?? 0, item.updatedAt || 0);
}

export function shouldTreatWatchCheckpointAsReplayReset(
  candidate: ContinueWatchingItem,
  baseline?: ContinueWatchingItem,
  options: WatchCheckpointCompareOptions = {},
): boolean {
  if (!baseline) return false;

  const candidateResume = getWatchCheckpoint(candidate);
  const baselineResume = getWatchCheckpoint(baseline);
  if (!(candidateResume >= 5 && candidateResume + 5 < baselineResume)) return false;

  const candidateSessionId = candidate.sessionId?.trim();
  const baselineSessionId = baseline.sessionId?.trim();
  if (candidateSessionId && baselineSessionId && candidateSessionId === baselineSessionId) {
    return false;
  }

  return Boolean(options.allowProgressReset);
}

export function shouldPreferWatchCheckpoint(
  left: ContinueWatchingItem,
  right: ContinueWatchingItem,
  options: WatchCheckpointCompareOptions = {},
): boolean {
  if (left.deletedAt || right.deletedAt) {
    return getWatchMutationTime(left) > getWatchMutationTime(right);
  }
  if (shouldTreatWatchCheckpointAsReplayReset(right, left, options)) return false;
  if (shouldTreatWatchCheckpointAsReplayReset(left, right, options)) return true;

  const leftResume = getWatchCheckpoint(left);
  const rightResume = getWatchCheckpoint(right);
  if (Math.abs(leftResume - rightResume) > 5) return leftResume > rightResume;
  return (left.updatedAt || 0) > (right.updatedAt || 0);
}

function shouldKeepAuthoritativeLocalWatchUpsert(
  localItem: ContinueWatchingItem,
  cloudItem?: ContinueWatchingItem,
): boolean {
  if (!cloudItem) return true;
  if (cloudItem.deletedAt && cloudItem.deletedAt >= getWatchMutationTime(localItem)) return false;
  if (shouldTreatWatchCheckpointAsReplayReset(localItem, cloudItem)) return true;
  if (shouldTreatWatchCheckpointAsReplayReset(cloudItem, localItem)) return false;

  const localResume = getWatchCheckpoint(localItem);
  const cloudResume = getWatchCheckpoint(cloudItem);
  if (localResume > cloudResume + 5) return true;
  if (localResume + 5 < cloudResume) return false;
  return (localItem.updatedAt || 0) > (cloudItem.updatedAt || 0);
}

export function selectAuthoritativeLocalWatchUpserts(
  localItems: ContinueWatchingItem[],
  cloudItems: ContinueWatchingItem[],
): ContinueWatchingItem[] {
  if (localItems.length === 0) return [];

  const latestCloudItemByEpisode = new Map<string, ContinueWatchingItem>();
  for (const item of cloudItems) {
    const key = watchHistorySlugKey(item);
    const existing = latestCloudItemByEpisode.get(key);
    if (!existing || shouldPreferWatchCheckpoint(item, existing)) {
      latestCloudItemByEpisode.set(key, item);
    }
  }

  return localItems.filter((item) =>
    shouldKeepAuthoritativeLocalWatchUpsert(item, latestCloudItemByEpisode.get(watchHistorySlugKey(item)))
  );
}

function hydrateAuthoritativeCloudItemFromLocal(
  cloudItem: ContinueWatchingItem,
  localItem: ContinueWatchingItem,
): ContinueWatchingItem {
  const preferLocalCheckpoint = shouldPreferWatchCheckpoint(localItem, cloudItem);
  return {
    ...localItem,
    ...cloudItem,
    posterUrl: cloudItem.posterUrl || localItem.posterUrl || "",
    thumbUrl: cloudItem.thumbUrl || localItem.thumbUrl || "",
    originName: cloudItem.originName || localItem.originName || "",
    year: cloudItem.year || localItem.year,
    currentEpisode: cloudItem.currentEpisode || localItem.currentEpisode || "",
    episodeCurrent: cloudItem.episodeCurrent || localItem.episodeCurrent || "",
    movieName: cloudItem.movieName || localItem.movieName || cloudItem.movieSlug,
    episodeKey: cloudItem.episodeKey || localItem.episodeKey || resolveContinueEpisodeKey(cloudItem.episodeName, cloudItem.episodeSlug),
    episodeSlug: cloudItem.episodeSlug || localItem.episodeSlug,
    embedUrl: cloudItem.embedUrl || localItem.embedUrl,
    m3u8Url: cloudItem.m3u8Url || localItem.m3u8Url,
    mediaUrl: cloudItem.mediaUrl || localItem.mediaUrl,
    mpegtsUrl: cloudItem.mpegtsUrl || localItem.mpegtsUrl,
    currentTime: preferLocalCheckpoint ? localItem.currentTime : cloudItem.currentTime,
    resumeTime: preferLocalCheckpoint
      ? Math.max(localItem.resumeTime ?? 0, localItem.currentTime)
      : Math.max(cloudItem.resumeTime ?? 0, cloudItem.currentTime),
    duration: Math.max(cloudItem.duration, localItem.duration),
    progressSource: preferLocalCheckpoint
      ? localItem.progressSource || cloudItem.progressSource
      : cloudItem.progressSource || localItem.progressSource,
    subtitleLangUsed: cloudItem.subtitleLangUsed || localItem.subtitleLangUsed,
    qualityWatched: cloudItem.qualityWatched || localItem.qualityWatched,
    deviceName: cloudItem.deviceName || localItem.deviceName,
    deviceId: cloudItem.deviceId || localItem.deviceId,
    sessionId: preferLocalCheckpoint
      ? localItem.sessionId || cloudItem.sessionId
      : cloudItem.sessionId || localItem.sessionId,
    progressVersion: Math.max(cloudItem.progressVersion ?? 0, localItem.progressVersion ?? 0) || undefined,
    lastCheckpointAt: Math.max(cloudItem.lastCheckpointAt ?? 0, localItem.lastCheckpointAt ?? 0) || undefined,
    completedAt: cloudItem.completedAt || localItem.completedAt,
    updatedAt: Math.max(cloudItem.updatedAt || 0, localItem.updatedAt || 0),
  };
}

export function hydrateAuthoritativeCloudWatchHistory(
  cloudItems: ContinueWatchingItem[],
  localItems: ContinueWatchingItem[],
): ContinueWatchingItem[] {
  if (cloudItems.length === 0 || localItems.length === 0) return cloudItems;

  const latestLocalByEpisode = new Map<string, ContinueWatchingItem>();
  for (const item of localItems) {
    const key = watchHistoryKey(item);
    const existing = latestLocalByEpisode.get(key);
    if (!existing || shouldPreferWatchCheckpoint(item, existing)) {
      latestLocalByEpisode.set(key, item);
    }
  }

  return cloudItems.map((cloudItem) => {
    const localItem = latestLocalByEpisode.get(watchHistoryKey(cloudItem));
    return localItem ? hydrateAuthoritativeCloudItemFromLocal(cloudItem, localItem) : cloudItem;
  });
}

function shouldRepairHydratedCloudWatchHistory(
  cloudItem: ContinueWatchingItem,
  hydratedItem: ContinueWatchingItem,
): boolean {
  if (cloudItem.deletedAt) return false;
  const cloudCheckpoint = getWatchCheckpoint(cloudItem);
  const hydratedCheckpoint = getWatchCheckpoint(hydratedItem);
  if (cloudItem.duration <= 0 && hydratedItem.duration > 0) return true;
  if (cloudCheckpoint <= 0 && hydratedCheckpoint > 0) return true;
  return false;
}

export function selectHydratedCloudHistoryRepairs(
  cloudItems: ContinueWatchingItem[],
  hydratedItems: ContinueWatchingItem[],
): ContinueWatchingItem[] {
  if (cloudItems.length === 0 || hydratedItems.length === 0) return [];

  const hydratedByKey = new Map(hydratedItems.map((item) => [watchHistoryKey(item), item]));
  return cloudItems
    .map((cloudItem) => {
      const hydratedItem = hydratedByKey.get(watchHistoryKey(cloudItem));
      return hydratedItem && shouldRepairHydratedCloudWatchHistory(cloudItem, hydratedItem)
        ? hydratedItem
        : null;
    })
    .filter((item): item is ContinueWatchingItem => Boolean(item));
}
