import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject, RefObject } from "react";
import { mediaRuntime } from "../../runtime";
import { tryEnterPlayerFullscreen, type FullscreenVideoLike } from "../player-playback";
import {
  shouldDelayFullscreenReentryConfirmation,
  shouldPreserveAndroidFullscreenOnReentryExit,
} from "./fullscreen-reentry-policy";
import type { FullscreenOrientationMode, PlaybackPlatformProfile, PlaybackRuntimeState, PlayerAspectMode } from "./types";
import { getScreenOrientationControls, isVideoPlayerKind, resolveFullscreenOrientationModeFromEnvironment } from "./utils";

type SetPlaybackRuntimeState = (
  patch: Partial<PlaybackRuntimeState> | ((current: PlaybackRuntimeState) => Partial<PlaybackRuntimeState>)
) => void;

interface FullscreenControllerOptions {
  playerContainerRef: RefObject<HTMLDivElement>;
  videoRef: RefObject<HTMLVideoElement>;
  state: PlaybackRuntimeState;
  stateRef: MutableRefObject<PlaybackRuntimeState>;
  isAndroidCompact: boolean;
  platformProfile: PlaybackPlatformProfile;
  setSessionState: SetPlaybackRuntimeState;
  syncPlayerViewport: () => void;
  revealControls: () => void;
  routeEpisodeName: string;
  routeEpisodeSlug: string;
}

function resolveOrientationModeFromScreen(): FullscreenOrientationMode {
  const orientation = getScreenOrientationControls();
  return resolveFullscreenOrientationModeFromEnvironment({
    orientationType: orientation?.type ?? null,
  });
}

export function useFullscreenController({
  playerContainerRef,
  videoRef,
  state,
  stateRef,
  isAndroidCompact,
  platformProfile,
  setSessionState,
  syncPlayerViewport,
  revealControls,
  routeEpisodeName,
  routeEpisodeSlug,
}: FullscreenControllerOptions) {
  const wasFullscreenRef = useRef(false);
  const preferredFullscreenOrientationRef = useRef<FullscreenOrientationMode | null>(null);
  const postFullscreenExitOrientationRef = useRef<FullscreenOrientationMode | null>(null);
  const pendingFullscreenReentryRef = useRef(false);
  const fullscreenReentryAttemptRef = useRef(0);
  const fullscreenReentryClearTimerRef = useRef<number | null>(null);
  const [fullscreenReentryRequestId, setFullscreenReentryRequestId] = useState(0);

  const clearPendingFullscreenReentry = useCallback(() => {
    pendingFullscreenReentryRef.current = false;
    fullscreenReentryAttemptRef.current = 0;
    if (fullscreenReentryClearTimerRef.current !== null) {
      window.clearTimeout(fullscreenReentryClearTimerRef.current);
      fullscreenReentryClearTimerRef.current = null;
    }
  }, []);

  const getFullscreenAspectMode = useCallback((mode: FullscreenOrientationMode): PlayerAspectMode => {
    return mode === "portrait"
      ? platformProfile.fullscreenAspectModePortrait
      : platformProfile.fullscreenAspectModeLandscape;
  }, [platformProfile.fullscreenAspectModeLandscape, platformProfile.fullscreenAspectModePortrait]);

  const unlockOrientation = useCallback(() => {
    void mediaRuntime.setPlayerOrientation("auto").catch(() => {});
    const orientationApi = getScreenOrientationControls();
    if (!orientationApi?.unlock) return;
    try {
      orientationApi.unlock();
    } catch {
      // Runtime không hỗ trợ unlock orientation.
    }
  }, []);

  const lockOrientation = useCallback((mode: FullscreenOrientationMode) => {
    void mediaRuntime.setPlayerOrientation(mode).catch(() => {});
    const orientationApi = getScreenOrientationControls();
    if (!orientationApi?.lock) return;
    const lock = orientationApi.lock.bind(orientationApi);

    const candidates = mode === "landscape"
      ? ["landscape", "landscape-primary"]
      : ["portrait", "portrait-primary"];

    void (async () => {
      for (const candidate of candidates) {
        try {
          await lock(candidate);
          return;
        } catch {
          // Try Android/WebView-compatible fallback next.
        }
      }
    })();
  }, []);

  const applyFullscreenOrientationMode = useCallback((nextMode: FullscreenOrientationMode) => {
    setSessionState((current) => {
      const nextAspectMode = getFullscreenAspectMode(nextMode);
      if (current.fullscreenOrientationMode === nextMode && current.playerAspectMode === nextAspectMode) {
        return {};
      }
      return {
        fullscreenOrientationMode: nextMode,
        playerAspectMode: nextAspectMode,
      };
    });
  }, [getFullscreenAspectMode, setSessionState]);

  const resolveTargetFullscreenOrientationMode = useCallback((): FullscreenOrientationMode => {
    return isAndroidCompact ? "landscape" : resolveOrientationModeFromScreen();
  }, [isAndroidCompact]);

  const exitPlayerFullscreen = useCallback(async (options?: { lockOrientationMode?: FullscreenOrientationMode | null }) => {
    const nextOrientationMode = options?.lockOrientationMode ?? (isAndroidCompact ? "portrait" : null);
    postFullscreenExitOrientationRef.current = nextOrientationMode;
    clearPendingFullscreenReentry();

    if (nextOrientationMode) {
      lockOrientation(nextOrientationMode);
    }

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    setSessionState({
      isFullscreen: false,
      isPlayerLocked: false,
      isAutoRotateEnabled: false,
      fullscreenOrientationMode: nextOrientationMode ?? "landscape",
      sidebarOpen: false,
    });
    if (!document.fullscreenElement && !nextOrientationMode) {
      unlockOrientation();
    }
    syncPlayerViewport();
  }, [clearPendingFullscreenReentry, isAndroidCompact, lockOrientation, setSessionState, syncPlayerViewport, unlockOrientation]);

  const requestFullscreen = useCallback(async () => {
    const element = playerContainerRef.current;
    if (!element) return;

    if (state.isFullscreen) {
      await exitPlayerFullscreen();
      return;
    }

    if (document.fullscreenElement && document.fullscreenElement !== element) {
      await document.exitFullscreen().catch(() => {});
    }

    const entered = await tryEnterPlayerFullscreen({
      element,
      video: videoRef.current as FullscreenVideoLike | null,
      allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(state.playerKind),
    });

    if (!entered && !isAndroidCompact) return;
    const nextOrientationMode = resolveTargetFullscreenOrientationMode();

    setSessionState({
      isPlayerLocked: false,
      isAutoRotateEnabled: false,
      fullscreenOrientationMode: nextOrientationMode,
      sidebarOpen: false,
      playerAspectMode: getFullscreenAspectMode(nextOrientationMode),
      isFullscreen: true,
    });
    lockOrientation(nextOrientationMode);
    syncPlayerViewport();
  }, [exitPlayerFullscreen, getFullscreenAspectMode, isAndroidCompact, lockOrientation, platformProfile.allowVideoFullscreenFallback, playerContainerRef, resolveTargetFullscreenOrientationMode, setSessionState, state.isFullscreen, state.playerKind, syncPlayerViewport, videoRef]);

  const enterLandscapeFullscreen = useCallback(async () => {
    const targetMode: FullscreenOrientationMode = "landscape";
    preferredFullscreenOrientationRef.current = targetMode;

    if (!state.isFullscreen) {
      const element = playerContainerRef.current;
      if (!element) return;

      if (document.fullscreenElement && document.fullscreenElement !== element) {
        await document.exitFullscreen().catch(() => {});
      }

      const entered = await tryEnterPlayerFullscreen({
        element,
        video: videoRef.current as FullscreenVideoLike | null,
        allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(state.playerKind),
      });

      if (!entered && !isAndroidCompact) return;

      setSessionState({
        isPlayerLocked: false,
        isAutoRotateEnabled: false,
        fullscreenOrientationMode: targetMode,
        sidebarOpen: false,
        playerAspectMode: getFullscreenAspectMode(targetMode),
        isFullscreen: true,
      });
    } else {
      setSessionState({
        fullscreenOrientationMode: targetMode,
        playerAspectMode: getFullscreenAspectMode(targetMode),
        isCompactControlMenuOpen: false,
      });
    }

    applyFullscreenOrientationMode(targetMode);
    lockOrientation(targetMode);
    syncPlayerViewport();
    revealControls();
  }, [applyFullscreenOrientationMode, getFullscreenAspectMode, isAndroidCompact, lockOrientation, platformProfile.allowVideoFullscreenFallback, playerContainerRef, revealControls, setSessionState, state.isFullscreen, state.playerKind, syncPlayerViewport, videoRef]);

  const onToggleFullscreen = useCallback(() => {
    void requestFullscreen();
    revealControls();
  }, [requestFullscreen, revealControls]);

  const toggleFullscreenOrientation = useCallback(async () => {
    const targetMode: FullscreenOrientationMode =
      state.fullscreenOrientationMode === "landscape" ? "portrait" : "landscape";
    preferredFullscreenOrientationRef.current = targetMode;

    if (!state.isFullscreen) {
      const element = playerContainerRef.current;
      if (!element) return;

      if (document.fullscreenElement && document.fullscreenElement !== element) {
        await document.exitFullscreen().catch(() => {});
      }

      const entered = await tryEnterPlayerFullscreen({
        element,
        video: videoRef.current as FullscreenVideoLike | null,
        allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(state.playerKind),
      });

      if (!entered && !isAndroidCompact) return;
    }

    setSessionState({
      isPlayerLocked: false,
      isAutoRotateEnabled: false,
      fullscreenOrientationMode: targetMode,
      sidebarOpen: false,
      playerAspectMode: getFullscreenAspectMode(targetMode),
      isFullscreen: true,
      isCompactControlMenuOpen: false,
    });
    lockOrientation(targetMode);
    syncPlayerViewport();
    revealControls();
  }, [getFullscreenAspectMode, isAndroidCompact, lockOrientation, platformProfile.allowVideoFullscreenFallback, playerContainerRef, revealControls, setSessionState, state.fullscreenOrientationMode, state.isFullscreen, state.playerKind, syncPlayerViewport, videoRef]);

  const scheduleFullscreenReentry = useCallback(() => {
    pendingFullscreenReentryRef.current = true;
    fullscreenReentryAttemptRef.current = 0;
    setFullscreenReentryRequestId((current) => current + 1);
    if (fullscreenReentryClearTimerRef.current !== null) {
      window.clearTimeout(fullscreenReentryClearTimerRef.current);
    }
    fullscreenReentryClearTimerRef.current = window.setTimeout(() => {
      clearPendingFullscreenReentry();
    }, 2500);
  }, [clearPendingFullscreenReentry]);

  useEffect(() => {
    if (!pendingFullscreenReentryRef.current) return;

    const activeFullscreenElement = document.fullscreenElement;
    if (activeFullscreenElement === playerContainerRef.current) {
      const nextMode = resolveTargetFullscreenOrientationMode();
      setSessionState({
        isFullscreen: true,
        fullscreenOrientationMode: nextMode,
        playerAspectMode: getFullscreenAspectMode(nextMode),
        sidebarOpen: false,
      });
      lockOrientation(nextMode);
      syncPlayerViewport();

      if (!shouldDelayFullscreenReentryConfirmation({
        isAndroidCompact,
        isTargetStillFullscreen: true,
      })) {
        pendingFullscreenReentryRef.current = false;
        fullscreenReentryAttemptRef.current = 0;
        return;
      }
    }

    if (fullscreenReentryAttemptRef.current > 0) {
      pendingFullscreenReentryRef.current = false;
      fullscreenReentryAttemptRef.current = 0;
      return;
    }

    fullscreenReentryAttemptRef.current = 1;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const element = playerContainerRef.current;
      if (!element) {
        pendingFullscreenReentryRef.current = false;
        fullscreenReentryAttemptRef.current = 0;
        return;
      }
      if (document.fullscreenElement === element) {
        if (shouldDelayFullscreenReentryConfirmation({
          isAndroidCompact,
          isTargetStillFullscreen: true,
        })) {
          const nextMode = resolveTargetFullscreenOrientationMode();
          setSessionState({
            isFullscreen: true,
            fullscreenOrientationMode: nextMode,
            playerAspectMode: getFullscreenAspectMode(nextMode),
            sidebarOpen: false,
          });
          lockOrientation(nextMode);
          syncPlayerViewport();
          return;
        }

        clearPendingFullscreenReentry();
        const nextMode = resolveTargetFullscreenOrientationMode();
        setSessionState({
          isFullscreen: true,
          fullscreenOrientationMode: nextMode,
          playerAspectMode: getFullscreenAspectMode(nextMode),
          sidebarOpen: false,
        });
        lockOrientation(nextMode);
        syncPlayerViewport();
        return;
      }
      void tryEnterPlayerFullscreen({
        element,
        video: videoRef.current as FullscreenVideoLike | null,
        allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(stateRef.current.playerKind),
      }).then((entered) => {
        if (cancelled) return;
        clearPendingFullscreenReentry();
        if (!entered && !isAndroidCompact) return;
        const nextMode = resolveTargetFullscreenOrientationMode();
        setSessionState({
          isFullscreen: true,
          fullscreenOrientationMode: nextMode,
          playerAspectMode: getFullscreenAspectMode(nextMode),
          sidebarOpen: false,
        });
        lockOrientation(nextMode);
        syncPlayerViewport();
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    getFullscreenAspectMode,
    fullscreenReentryRequestId,
    isAndroidCompact,
    clearPendingFullscreenReentry,
    lockOrientation,
    platformProfile.allowVideoFullscreenFallback,
    playerContainerRef,
    routeEpisodeName,
    routeEpisodeSlug,
    resolveTargetFullscreenOrientationMode,
    setSessionState,
    stateRef,
    syncPlayerViewport,
    videoRef,
  ]);

  useEffect(() => {
    const onFullscreenChange = () => {
      const fullscreenElement = document.fullscreenElement;
      const active = fullscreenElement === playerContainerRef.current;
      const postExitOrientation = postFullscreenExitOrientationRef.current ?? (isAndroidCompact ? "portrait" : null);
      const shouldPreserveReentry = !active && shouldPreserveAndroidFullscreenOnReentryExit({
        isAndroidCompact,
        isReentryPending: pendingFullscreenReentryRef.current,
        hasPostExitOrientation: Boolean(postFullscreenExitOrientationRef.current),
      });
      const nextOrientationMode = active || shouldPreserveReentry
        ? preferredFullscreenOrientationRef.current ?? resolveTargetFullscreenOrientationMode()
        : postExitOrientation ?? stateRef.current.fullscreenOrientationMode;

      if (shouldPreserveReentry) {
        setSessionState({
          isFullscreen: true,
          fullscreenOrientationMode: nextOrientationMode,
          playerAspectMode: getFullscreenAspectMode(nextOrientationMode),
          isAutoRotateEnabled: false,
          sidebarOpen: false,
        });
        lockOrientation(nextOrientationMode);
        const element = playerContainerRef.current;
        if (element) {
          void tryEnterPlayerFullscreen({
            element,
            video: videoRef.current as FullscreenVideoLike | null,
            allowVideoFallback: platformProfile.allowVideoFullscreenFallback && isVideoPlayerKind(stateRef.current.playerKind),
          }).then((entered) => {
            if (entered || isAndroidCompact) {
              setSessionState({
                isFullscreen: true,
                fullscreenOrientationMode: nextOrientationMode,
                playerAspectMode: getFullscreenAspectMode(nextOrientationMode),
                sidebarOpen: false,
              });
            }
          }).catch(() => {});
        }
        revealControls();
        syncPlayerViewport();
        return;
      }

      setSessionState({
        isFullscreen: active,
        fullscreenOrientationMode: nextOrientationMode,
        playerAspectMode: active ? getFullscreenAspectMode(nextOrientationMode) : stateRef.current.playerAspectMode,
        isAutoRotateEnabled: active ? stateRef.current.isAutoRotateEnabled : false,
        sidebarOpen: active ? false : stateRef.current.sidebarOpen,
      });
      if (!active) {
        preferredFullscreenOrientationRef.current = null;
        if (postExitOrientation) {
          lockOrientation(postExitOrientation);
          postFullscreenExitOrientationRef.current = null;
        } else {
          unlockOrientation();
        }
      }
      revealControls();
      syncPlayerViewport();
    };

    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [getFullscreenAspectMode, isAndroidCompact, lockOrientation, platformProfile.allowVideoFullscreenFallback, playerContainerRef, resolveTargetFullscreenOrientationMode, revealControls, setSessionState, stateRef, syncPlayerViewport, unlockOrientation, videoRef]);

  useEffect(() => {
    if (!state.isFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;
    document.body.style.overflow = "hidden";
    document.body.style.touchAction = "none";
    syncPlayerViewport();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
    };
  }, [state.isFullscreen, syncPlayerViewport]);

  useEffect(() => {
    if (!isAndroidCompact) return;

    const handleNativeFullscreenBack = () => {
      if (!stateRef.current.isFullscreen) return;
      void exitPlayerFullscreen({ lockOrientationMode: "portrait" });
    };

    window.addEventListener("cp:android-fullscreen-back", handleNativeFullscreenBack);
    return () => window.removeEventListener("cp:android-fullscreen-back", handleNativeFullscreenBack);
  }, [exitPlayerFullscreen, isAndroidCompact, stateRef]);

  useEffect(() => {
    if (!isAndroidCompact) {
      return;
    }

    let disposed = false;

    const syncImmersiveMode = async (enabled: boolean) => {
      try {
        await mediaRuntime.setPlayerImmersiveMode(enabled);
      } catch {
        if (!disposed) {
          // Web fullscreen vẫn chạy được, chỉ thiếu immersive shell.
        }
      }
    };

    void syncImmersiveMode(state.isFullscreen);

    return () => {
      disposed = true;
      void syncImmersiveMode(false);
    };
  }, [isAndroidCompact, state.isFullscreen]);

  useEffect(() => {
    if (!isAndroidCompact) return;

    const handleViewportChange = () => {
      if (stateRef.current.isFullscreen) {
        const nextMode = resolveTargetFullscreenOrientationMode();
        preferredFullscreenOrientationRef.current = stateRef.current.isAutoRotateEnabled ? nextMode : preferredFullscreenOrientationRef.current;
        applyFullscreenOrientationMode(preferredFullscreenOrientationRef.current ?? nextMode);
      }
      syncPlayerViewport();
    };

    const orientationApi = getScreenOrientationControls();
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("orientationchange", handleViewportChange);
    orientationApi?.addEventListener?.("change", handleViewportChange);
    handleViewportChange();

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("orientationchange", handleViewportChange);
      orientationApi?.removeEventListener?.("change", handleViewportChange);
    };
  }, [applyFullscreenOrientationMode, isAndroidCompact, resolveTargetFullscreenOrientationMode, stateRef, syncPlayerViewport]);

  useEffect(() => {
    if (!isAndroidCompact) return;

    if (state.isFullscreen && !wasFullscreenRef.current) {
      const nextMode = resolveTargetFullscreenOrientationMode();
      setSessionState({
        playerAspectMode: getFullscreenAspectMode(nextMode),
        fullscreenOrientationMode: nextMode,
      });
    }

    wasFullscreenRef.current = state.isFullscreen;
  }, [getFullscreenAspectMode, isAndroidCompact, resolveTargetFullscreenOrientationMode, setSessionState, state.isFullscreen]);

  return {
    enterLandscapeFullscreen,
    exitPlayerFullscreen,
    onToggleFullscreen,
    scheduleFullscreenReentry,
    syncPlayerViewport,
    toggleFullscreenOrientation,
  };
}
