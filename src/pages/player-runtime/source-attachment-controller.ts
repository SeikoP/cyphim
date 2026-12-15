import { useEffect, useRef } from "react";
import type { MutableRefObject, RefObject } from "react";
import {
  attachDirectMediaSource,
  attachHlsJsSource,
  attachMpegTsSource,
  attachNativeHlsSource,
} from "./source-adapters";
import type { PlaybackRuntimeState, PlaybackSourceAttachment, QualityOption } from "./types";

type SetPlaybackRuntimeState = (
  patch: Partial<PlaybackRuntimeState> | ((current: PlaybackRuntimeState) => Partial<PlaybackRuntimeState>)
) => void;

interface SourceAttachmentControllerOptions {
  videoRef: RefObject<HTMLVideoElement>;
  playbackAttachmentRef: MutableRefObject<PlaybackSourceAttachment | null>;
  attachSessionRef: MutableRefObject<number>;
  startupPlayRequestRef: MutableRefObject<(() => Promise<void> | void) | null>;
  resolvedEmbedUrl: string;
  resolvedM3u8Url: string;
  resolvedMediaUrl: string;
  resolvedMpegtsUrl: string;
  preferNativeDirectPlayback?: boolean;
  recoveryKey: string;
  startupTimeoutMs: number;
  setSessionState: SetPlaybackRuntimeState;
  getPendingResume: () => number;
  applyResumePosition: (video: HTMLVideoElement | null) => void;
  syncVisualState: () => void;
  tryStartPlaybackAfterResume: (video: HTMLVideoElement | null, playFn?: () => Promise<void> | void, force?: boolean) => boolean;
  handlePlaybackFailure: (reason: string) => void;
  switchToAlternativeHls: (reason: string) => boolean;
  switchToEmbedFallback: (reason: string) => boolean;
}

export function useSourceAttachmentController({
  videoRef,
  playbackAttachmentRef,
  attachSessionRef,
  startupPlayRequestRef,
  resolvedEmbedUrl,
  resolvedM3u8Url,
  resolvedMediaUrl,
  resolvedMpegtsUrl,
  preferNativeDirectPlayback = false,
  recoveryKey,
  startupTimeoutMs,
  setSessionState,
  getPendingResume,
  applyResumePosition,
  syncVisualState,
  tryStartPlaybackAfterResume,
  handlePlaybackFailure,
  switchToAlternativeHls,
  switchToEmbedFallback,
}: SourceAttachmentControllerOptions) {
  const latestRuntimeHandlersRef = useRef({
    recoveryKey,
    getPendingResume,
    applyResumePosition,
    syncVisualState,
    tryStartPlaybackAfterResume,
    handlePlaybackFailure,
    switchToAlternativeHls,
    switchToEmbedFallback,
  });

  useEffect(() => {
    latestRuntimeHandlersRef.current = {
      recoveryKey,
      getPendingResume,
      applyResumePosition,
      syncVisualState,
      tryStartPlaybackAfterResume,
      handlePlaybackFailure,
      switchToAlternativeHls,
      switchToEmbedFallback,
    };
  }, [
    recoveryKey,
    getPendingResume,
    applyResumePosition,
    syncVisualState,
    tryStartPlaybackAfterResume,
    handlePlaybackFailure,
    switchToAlternativeHls,
    switchToEmbedFallback,
  ]);

  useEffect(() => {
    const video = videoRef.current;
    let cancelled = false;
    const attachSessionId = attachSessionRef.current + 1;
    attachSessionRef.current = attachSessionId;
    const isStaleAttachSession = () => cancelled || attachSessionId !== attachSessionRef.current;

    playbackAttachmentRef.current?.detach();
    playbackAttachmentRef.current = null;
    startupPlayRequestRef.current = null;
    setSessionState({
      qualityOptions: [],
      selectedQualityLevel: -1,
      playerError: null,
      startupIssue: null,
      phase: "idle",
      playbackSurface: "none",
    });

    const createCommonHooks = () => ({
      onPhaseChange: (phase: PlaybackRuntimeState["phase"]) => setSessionState({ phase }),
      onMetadataReady: () => {
        if (isStaleAttachSession()) return;
        latestRuntimeHandlersRef.current.applyResumePosition(video);
        latestRuntimeHandlersRef.current.syncVisualState();
        setSessionState({ phase: "awaiting-resume" });
      },
      onCanStart: () => {
        if (isStaleAttachSession()) return;
        startupPlayRequestRef.current = () => video?.play();
        void latestRuntimeHandlersRef.current.tryStartPlaybackAfterResume(video, () => video?.play());
      },
      onFatalError: (reason: string) => {
        if (isStaleAttachSession()) return;
        latestRuntimeHandlersRef.current.handlePlaybackFailure(reason);
      },
    });

    const attachSource = async () => {
      if (!video || preferNativeDirectPlayback) {
        if (video) {
          video.pause();
          video.removeAttribute("src");
          video.load();
        }
        if (resolvedM3u8Url) {
          setSessionState({ playerKind: "hls", playbackSurface: "native", phase: "ready" });
        } else if (resolvedMediaUrl) {
          setSessionState({ playerKind: "media", playbackSurface: "native", phase: "ready" });
        } else if (resolvedMpegtsUrl) {
          setSessionState({ playerKind: "mpegts", playbackSurface: "native", phase: "ready" });
        } else if (resolvedEmbedUrl) {
          // Nguồn chỉ có embed thì không có <video>: vẫn phải đánh dấu là embed để điều khiển/lưu tiến độ đúng.
          setSessionState({ playerKind: "embed", playbackSurface: "web", phase: "ready" });
        } else {
          setSessionState({ playerKind: "none", playbackSurface: "none", phase: "idle" });
        }
        return;
      }

      if (resolvedM3u8Url) {
        setSessionState({
          playerKind: "hls",
          playbackSurface: "web",
          phase: "attaching",
        });
        const hooks = {
          ...createCommonHooks(),
          onQualityOptionsChange: (qualityOptions: QualityOption[]) => setSessionState({ qualityOptions, selectedQualityLevel: -1 }),
          onRecovering: (reason: string) => {
            if (isStaleAttachSession()) return;
            setSessionState({ playerError: reason, phase: "recovering" });
          },
        };

        const hlsAttachment = await attachHlsJsSource({
          video,
          url: resolvedM3u8Url,
          resumeAt: latestRuntimeHandlersRef.current.getPendingResume(),
          recoveryKey: latestRuntimeHandlersRef.current.recoveryKey,
          startupTimeoutMs,
          hooks,
          onFallbackAlternative: (reason) => latestRuntimeHandlersRef.current.switchToAlternativeHls(reason),
          onFallbackEmbed: (reason) => latestRuntimeHandlersRef.current.switchToEmbedFallback(reason),
        });

        if (isStaleAttachSession()) {
          hlsAttachment?.detach();
          return;
        }

        if (hlsAttachment) {
          playbackAttachmentRef.current = hlsAttachment;
          return;
        }

        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          playbackAttachmentRef.current = attachNativeHlsSource({
            video,
            url: resolvedM3u8Url,
            recoveryKey: latestRuntimeHandlersRef.current.recoveryKey,
            startupTimeoutMs,
            hooks,
          });
          return;
        }

        setSessionState({ playerError: "Thiết bị không hỗ trợ phát HLS.", phase: "failed" });
        return;
      }

      if (resolvedMediaUrl) {
        setSessionState({
          playerKind: "media",
          playbackSurface: "web",
          phase: "attaching",
        });
        playbackAttachmentRef.current = attachDirectMediaSource({
          video,
          url: resolvedMediaUrl,
          recoveryKey: latestRuntimeHandlersRef.current.recoveryKey,
          startupTimeoutMs,
          hooks: createCommonHooks(),
        });
        return;
      }

      if (resolvedMpegtsUrl) {
        setSessionState({
          playerKind: "mpegts",
          playbackSurface: "web",
          phase: "attaching",
        });
        const mpegtsAttachment = await attachMpegTsSource({
          video,
          url: resolvedMpegtsUrl,
          recoveryKey: latestRuntimeHandlersRef.current.recoveryKey,
          startupTimeoutMs,
          hooks: createCommonHooks(),
        });
        // Phiên attach đã bị thay thế trong lúc chờ: huỷ nguồn mới tạo để không rò rỉ/ghi đè nguồn hiện tại.
        if (isStaleAttachSession()) {
          mpegtsAttachment?.detach();
          return;
        }
        playbackAttachmentRef.current = mpegtsAttachment;
        return;
      }

      if (resolvedEmbedUrl) {
        setSessionState({
          playerKind: "embed",
          playbackSurface: "web",
          phase: "ready",
        });
        video.pause();
        video.removeAttribute("src");
        video.load();
        return;
      }

      setSessionState({
        playerKind: "none",
        playbackSurface: "none",
        phase: "idle",
      });
      video.pause();
      video.removeAttribute("src");
      video.load();
    };

    void attachSource().catch((error) => {
      if (isStaleAttachSession()) return;
      const reason = error instanceof Error ? error.message : "Không thể khởi tạo trình phát.";
      latestRuntimeHandlersRef.current.handlePlaybackFailure(reason);
    });

    return () => {
      cancelled = true;
      if (attachSessionRef.current === attachSessionId) {
        attachSessionRef.current += 1;
      }
      startupPlayRequestRef.current = null;
      playbackAttachmentRef.current?.detach();
      playbackAttachmentRef.current = null;
    };
  }, [
    attachSessionRef,
    playbackAttachmentRef,
    resolvedEmbedUrl,
    resolvedM3u8Url,
    resolvedMediaUrl,
    resolvedMpegtsUrl,
    preferNativeDirectPlayback,
    setSessionState,
    startupPlayRequestRef,
    startupTimeoutMs,
    videoRef,
  ]);
}
