import { useCallback } from "react";
import type { MutableRefObject } from "react";
import { isAudioCompatible } from "../../domain/media/server-audio";
import { normalizeEpisodeKey } from "../../lib/episode-identity";
import { registerPlaybackFailure } from "../../runtime/recovery/playback-recovery";
import type { EpisodeItem } from "../../types/movie";
import type { PlaybackRuntimeState } from "./types";
import type { PlaybackRouteState } from "./utils";

type SetPlaybackRuntimeState = (
  patch: Partial<PlaybackRuntimeState> | ((current: PlaybackRuntimeState) => Partial<PlaybackRuntimeState>)
) => void;

interface PlaybackRecoveryControllerOptions {
  recoveryKey: string;
  routeState: PlaybackRouteState;
  state: PlaybackRuntimeState;
  switchedServerKeysRef: MutableRefObject<Set<string>>;
  setSessionState: SetPlaybackRuntimeState;
  jumpToEpisode: (
    targetEpisode: EpisodeItem,
    targetServerName: string,
    requestedSourcePreference?: "embed" | "direct",
    options?: { resumeAt?: number; forceResume?: boolean }
  ) => void;
}

export function usePlaybackRecoveryController({
  recoveryKey,
  routeState,
  state,
  switchedServerKeysRef,
  setSessionState,
  jumpToEpisode,
}: PlaybackRecoveryControllerOptions) {
  const handlePlaybackFailure = useCallback((reason: string) => {
    const recovery = registerPlaybackFailure(recoveryKey, reason);
    if (recovery.shouldRecover) {
      setSessionState({
        playerError: `${reason} Đã tự động xóa cache phát video sau ${recovery.count} lỗi lặp lại. Hãy mở lại tập để lấy nguồn mới từ API.`,
        phase: "failed",
      });
      return;
    }
    setSessionState({ playerError: `Lỗi phát video: ${reason}`, phase: "failed" });
  }, [recoveryKey, setSessionState]);

  const findAlternativePlaybackEpisode = useCallback((): {
    episode: EpisodeItem;
    serverName: string;
    sourcePreference?: "direct" | "embed";
  } | null => {
    if (!state.availableServers.length) return null;

    const requestedEpisodeKey = normalizeEpisodeKey(routeState.episodeName, routeState.episodeSlug);
    const candidates: Array<{ episode: EpisodeItem; serverName: string; sourcePreference: "direct" | "embed" }> = [];
    for (const server of state.availableServers) {
      if (server.name === state.resolvedServerName) continue;
      // Không tự đổi từ lồng tiếng sang Vietsub (hoặc ngược lại) khi chuyển nguồn dự phòng.
      if (state.resolvedServerName && !isAudioCompatible(state.resolvedServerName, server.name)) continue;
      for (const episode of server.items) {
        const episodeKey = episode.episodeKey || normalizeEpisodeKey(episode.name, episode.slug);
        const matchesEpisode = (
          (routeState.episodeSlug && episode.slug === routeState.episodeSlug) ||
          (requestedEpisodeKey && episodeKey === requestedEpisodeKey) ||
          episode.name === routeState.episodeName
        );
        if (!matchesEpisode) continue;

        if (episode.link_m3u8) {
          candidates.push({ episode, serverName: server.name, sourcePreference: "direct" });
        } else if (episode.link_embed) {
          candidates.push({ episode, serverName: server.name, sourcePreference: "embed" });
        }
      }
    }

    return candidates.find((candidate) => candidate.sourcePreference === "direct") || candidates[0] || null;
  }, [routeState.episodeName, routeState.episodeSlug, state.availableServers, state.resolvedServerName]);

  const switchToAlternativeHls = useCallback((reason: string): boolean => {
    const currentKey = `${routeState.movieSlug}::${routeState.episodeSlug || routeState.episodeName}::${state.resolvedServerName || "unknown"}`;
    if (switchedServerKeysRef.current.has(currentKey)) return false;

    const alternative = findAlternativePlaybackEpisode();
    if (!alternative) {
      setSessionState({ playerError: reason, phase: "failed" });
      return false;
    }

    switchedServerKeysRef.current.add(currentKey);
    setSessionState({
      playerError: alternative.sourcePreference === "embed"
        ? `${reason} Đang chuyển sang nguồn embed khác.`
        : `${reason} Đang chuyển sang server M3U8 khác.`,
      phase: "recovering",
    });
    const resumeAt = Math.max(
      routeState.resumeAt || 0,
      state.effectiveResumeAt || 0,
      state.playbackTime || 0
    );
    jumpToEpisode(
      alternative.episode,
      alternative.serverName,
      alternative.sourcePreference === "embed" ? "embed" : undefined,
      resumeAt > 0 ? { resumeAt, forceResume: true } : undefined
    );
    return true;
  }, [
    findAlternativePlaybackEpisode,
    jumpToEpisode,
    routeState.episodeName,
    routeState.episodeSlug,
    routeState.movieSlug,
    routeState.resumeAt,
    setSessionState,
    state.effectiveResumeAt,
    state.playbackTime,
    state.resolvedServerName,
    switchedServerKeysRef,
  ]);

  const switchToEmbedFallback = useCallback((reason: string): boolean => {
    if (!state.resolvedEmbedUrl) return false;
    setSessionState({
      playerError: `${reason} Chuyển sang nguồn embed.`,
      resolvedM3u8Url: "",
      resolvedMpegtsUrl: "",
      resolvedMediaUrl: "",
      playerKind: "embed",
      playbackSurface: "web",
      phase: "ready",
    });
    return true;
  }, [setSessionState, state.resolvedEmbedUrl]);

  return {
    handlePlaybackFailure,
    switchToAlternativeHls,
    switchToEmbedFallback,
  };
}
