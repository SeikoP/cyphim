import { useCallback } from "react";
import type { MutableRefObject } from "react";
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

  const findAlternativeHlsEpisode = useCallback((): { episode: EpisodeItem; serverName: string } | null => {
    if (!state.availableServers.length) return null;

    for (const server of state.availableServers) {
      if (server.name === state.resolvedServerName) continue;
      const matchedEpisode = server.items.find((episode) => {
        if (!episode.link_m3u8) return false;
        if (routeState.episodeSlug && episode.slug) return episode.slug === routeState.episodeSlug;
        return episode.name === routeState.episodeName;
      });
      if (matchedEpisode) {
        return { episode: matchedEpisode, serverName: server.name };
      }
    }

    return null;
  }, [routeState.episodeName, routeState.episodeSlug, state.availableServers, state.resolvedServerName]);

  const switchToAlternativeHls = useCallback((reason: string): boolean => {
    const currentKey = `${routeState.movieSlug}::${routeState.episodeSlug || routeState.episodeName}::${state.resolvedServerName || "unknown"}`;
    if (switchedServerKeysRef.current.has(currentKey)) return false;

    const alternative = findAlternativeHlsEpisode();
    if (!alternative) {
      setSessionState({ playerError: reason, phase: "failed" });
      return false;
    }

    switchedServerKeysRef.current.add(currentKey);
    setSessionState({ playerError: `${reason} Đang chuyển sang server M3U8 khác.`, phase: "recovering" });
    const resumeAt = Math.max(
      routeState.resumeAt || 0,
      state.effectiveResumeAt || 0,
      state.playbackTime || 0
    );
    jumpToEpisode(
      alternative.episode,
      alternative.serverName,
      undefined,
      resumeAt > 0 ? { resumeAt, forceResume: true } : undefined
    );
    return true;
  }, [
    findAlternativeHlsEpisode,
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
