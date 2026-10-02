import type { PlaybackSourcePreference } from "../../domain/media/playback-sources";
import type { PlaybackRuntimeState } from "./types";
import type { PlaybackRouteState } from "./utils";

export function resolveRoutePlaybackUrls(routeState: PlaybackRouteState) {
  const prefersEmbed = routeState.sourcePreference === "embed" && Boolean(routeState.embedUrl);
  return {
    resolvedEmbedUrl: routeState.embedUrl,
    resolvedM3u8Url: prefersEmbed ? "" : routeState.m3u8Url,
    resolvedMpegtsUrl: prefersEmbed ? "" : routeState.mpegtsUrl,
    resolvedMediaUrl: prefersEmbed ? "" : routeState.mediaUrl,
  };
}

export function resolveCurrentPlaybackSourcePreference(
  routeState: PlaybackRouteState,
  playerKind: PlaybackRuntimeState["playerKind"],
): PlaybackSourcePreference {
  if (playerKind === "embed") return "embed";
  return routeState.sourcePreference || "direct";
}
