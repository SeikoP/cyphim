import type {
  AndroidNativePlayerCheckpoint,
  AndroidNativePlayerEpisodeRouteTarget,
  AndroidNativePlayerLaunchPayload,
  AndroidNativePlayerResult,
  AndroidNativePlayerSourceKind,
} from "../../runtime/api/types";
import type { AppRuntimeStatus } from "../../runtime/status/runtime-status";
import type { EpisodeItem } from "../../types/movie";
import type { PlayerServer } from "../player-playback";
import type { PlaybackRouteState } from "./utils";

type SharedAndroidNativePlayerLaunch = {
  promise: Promise<AndroidNativePlayerResult>;
  checkpointListeners: Set<(checkpoint: AndroidNativePlayerCheckpoint) => void>;
};

const sharedAndroidNativePlayerLaunches = new Map<string, SharedAndroidNativePlayerLaunch>();

function isPlayableEpisodeTarget(episode: EpisodeItem | null | undefined): episode is EpisodeItem {
  return Boolean(episode?.link_embed || episode?.link_m3u8);
}

export function shouldUseAndroidNativePlayer(
  runtimeStatus: AppRuntimeStatus | null,
  sourceKind: string | null | undefined
): sourceKind is AndroidNativePlayerSourceKind {
  if (!runtimeStatus?.capabilities.supportsAndroidNativePlayback) {
    return false;
  }

  return sourceKind === "hls" || sourceKind === "media";
}

export function createAndroidNativeEpisodeRouteTarget(
  episode: EpisodeItem,
  serverName: string
): AndroidNativePlayerEpisodeRouteTarget {
  return {
    episodeName: episode.name,
    episodeSlug: episode.slug || "",
    serverName,
    embedUrl: episode.link_embed || "",
    m3u8Url: episode.link_m3u8 || "",
    mediaUrl: "",
    mpegtsUrl: "",
  };
}

export function createAndroidNativePlayerSessionKey(options: {
  routeState: PlaybackRouteState;
  sourceKind: AndroidNativePlayerSourceKind;
  sourceUrl: string;
  serverName: string;
}): string {
  const { routeState, sourceKind, sourceUrl, serverName } = options;
  return [
    routeState.movieSlug,
    routeState.episodeSlug || routeState.episodeName,
    serverName,
    sourceKind,
    sourceUrl,
  ].join("::");
}

function findCurrentEpisodeIndex(server: PlayerServer, routeState: PlaybackRouteState): number {
  return server.items.findIndex((episode) => {
    if (routeState.episodeSlug && episode.slug) {
      return episode.slug === routeState.episodeSlug;
    }
    return episode.name === routeState.episodeName;
  });
}

function findAdjacentPlayableEpisode(
  items: EpisodeItem[],
  startIndex: number,
  step: 1 | -1
): EpisodeItem | null {
  let cursor = startIndex + step;
  while (cursor >= 0 && cursor < items.length) {
    const candidate = items[cursor];
    if (isPlayableEpisodeTarget(candidate)) {
      return candidate;
    }
    cursor += step;
  }
  return null;
}

export function resolveAndroidNativeEpisodeNavigation(
  server: PlayerServer | undefined,
  routeState: PlaybackRouteState
): {
  nextEpisode: AndroidNativePlayerEpisodeRouteTarget | null;
  prevEpisode: AndroidNativePlayerEpisodeRouteTarget | null;
} {
  if (!server) {
    return {
      nextEpisode: null,
      prevEpisode: null,
    };
  }

  const currentIndex = findCurrentEpisodeIndex(server, routeState);
  if (currentIndex < 0) {
    return {
      nextEpisode: null,
      prevEpisode: null,
    };
  }

  const nextEpisode = findAdjacentPlayableEpisode(server.items, currentIndex, 1);
  const prevEpisode = findAdjacentPlayableEpisode(server.items, currentIndex, -1);

  return {
    nextEpisode: nextEpisode ? createAndroidNativeEpisodeRouteTarget(nextEpisode, server.name) : null,
    prevEpisode: prevEpisode ? createAndroidNativeEpisodeRouteTarget(prevEpisode, server.name) : null,
  };
}

export function createAndroidNativePlayerLaunchPayload(options: {
  routeState: PlaybackRouteState;
  sourceKind: AndroidNativePlayerSourceKind;
  sourceUrl: string;
  serverName: string;
  nextEpisode: AndroidNativePlayerEpisodeRouteTarget | null;
  prevEpisode: AndroidNativePlayerEpisodeRouteTarget | null;
}): AndroidNativePlayerLaunchPayload {
  const { routeState, sourceKind, sourceUrl, serverName, nextEpisode, prevEpisode } = options;
  const titleParts = [routeState.movieName, routeState.episodeName].filter(Boolean);

  return {
    mediaId: `${routeState.movieSlug}__${routeState.episodeName}`,
    sourceKind,
    sourceUrl,
    title: titleParts.join(" · "),
    resumeAt: Math.max(routeState.resumeAt || 0, 0),
    movieSlug: routeState.movieSlug,
    movieName: routeState.movieName || routeState.movieSlug,
    posterUrl: routeState.posterUrl,
    episodeName: routeState.episodeName,
    episodeSlug: routeState.episodeSlug || "",
    serverName,
    nextEpisode,
    prevEpisode,
  };
}

export function launchSharedAndroidNativePlayer(options: {
  sessionKey: string;
  launch: (onCheckpoint: (checkpoint: AndroidNativePlayerCheckpoint) => void) => Promise<AndroidNativePlayerResult>;
  onCheckpoint?: (checkpoint: AndroidNativePlayerCheckpoint) => void;
}): {
  promise: Promise<AndroidNativePlayerResult>;
  unsubscribe: () => void;
} {
  const { sessionKey, launch, onCheckpoint } = options;
  const existingLaunch = sharedAndroidNativePlayerLaunches.get(sessionKey);

  if (existingLaunch) {
    if (onCheckpoint) {
      existingLaunch.checkpointListeners.add(onCheckpoint);
    }

    return {
      promise: existingLaunch.promise,
      unsubscribe: () => {
        if (onCheckpoint) {
          existingLaunch.checkpointListeners.delete(onCheckpoint);
        }
      },
    };
  }

  const checkpointListeners = new Set<(checkpoint: AndroidNativePlayerCheckpoint) => void>();
  if (onCheckpoint) {
    checkpointListeners.add(onCheckpoint);
  }

  const sharedLaunch: SharedAndroidNativePlayerLaunch = {
    checkpointListeners,
    promise: launch((checkpoint) => {
      checkpointListeners.forEach((listener) => {
        listener(checkpoint);
      });
    }).finally(() => {
      sharedAndroidNativePlayerLaunches.delete(sessionKey);
    }),
  };

  sharedAndroidNativePlayerLaunches.set(sessionKey, sharedLaunch);

  return {
    promise: sharedLaunch.promise,
    unsubscribe: () => {
      if (onCheckpoint) {
        checkpointListeners.delete(onCheckpoint);
      }
    },
  };
}
