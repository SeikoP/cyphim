import type { EpisodeItem } from "../../types/movie";

export type PlayerKind = "none" | "embed" | "hls" | "media" | "mpegts";
export type PlaybackPhase = "idle" | "resolving-source" | "attaching" | "awaiting-resume" | "ready" | "playing" | "paused" | "recovering" | "ended" | "failed";
export type StartupIssue = "resume-timeout" | null;
export type FullscreenOrientationMode = "landscape" | "portrait";
export type PlayerAspectMode = "contain" | "cover" | "fill";
export type MobileGestureMode = "none" | "seek" | "volume" | "brightness";
export type TapZone = "left" | "center" | "right";
export type PlaybackSurfaceMode = "none" | "web" | "native";
export type EpisodeMetadataStatus = "idle" | "loading" | "ready" | "error";
export type ResumeResolutionStatus = "idle" | "pending" | "ready";

export interface QualityOption {
  height: number;
  bitrate: number;
}

export interface PlayerServer {
  name: string;
  items: EpisodeItem[];
}

export type MobileGestureHud = {
  type: Exclude<MobileGestureMode, "none">;
  label: string;
  detail: string;
  side?: "left" | "right" | "center";
  placement?: "center" | "top";
  tone?: "default" | "seek-compact";
} | null;

export type SeekFlash = {
  side: "left" | "right";
  label: string;
  key: number;
} | null;

export interface PlaybackPlatformProfile {
  platformTarget: "android" | "desktop";
  startupTimeoutMs: number;
  startupRetryIntervalMs: number;
  startupRetryAttempts: number;
  autoHideDelayMs: number;
  defaultAspectMode: PlayerAspectMode;
  fullscreenAspectModeLandscape: PlayerAspectMode;
  fullscreenAspectModePortrait: PlayerAspectMode;
  initialSidebarOpen: boolean;
  theaterModeDefault: boolean;
  allowVideoFullscreenFallback: boolean;
  compactUi: boolean;
  showCenterTransportWhilePlaying: boolean;
}

export interface PlaybackStartupGateResult {
  canStart: boolean;
  issue: StartupIssue;
}

export interface PlaybackRuntimeState {
  phase: PlaybackPhase;
  startupIssue: StartupIssue;
  playerError: string | null;
  resolvedEmbedUrl: string;
  resolvedM3u8Url: string;
  resolvedMpegtsUrl: string;
  resolvedMediaUrl: string;
  isResolvingSource: boolean;
  episodeMetadataStatus: EpisodeMetadataStatus;
  resumeResolutionStatus: ResumeResolutionStatus;
  effectiveResumeAt: number;
  availableServers: PlayerServer[];
  resolvedServerName: string;
  autoplayCountdown: number;
  nextEpisode: EpisodeItem | null;
  playerKind: PlayerKind;
  playbackSurface: PlaybackSurfaceMode;
  qualityOptions: QualityOption[];
  selectedQualityLevel: number;
  sidebarOpen: boolean;
  isTheaterMode: boolean;
  isLightsOff: boolean;
  isFullscreen: boolean;
  fullscreenOrientationMode: FullscreenOrientationMode;
  isAutoRotateEnabled: boolean;
  playerAspectMode: PlayerAspectMode;
  controlsVisible: boolean;
  isPointerInsidePlayer: boolean;
  isPlayerLocked: boolean;
  isCompactControlMenuOpen: boolean;
  isPlaying: boolean;
  playbackTime: number;
  playbackDuration: number;
  isSeekingSlider: boolean;
  brightnessLevel: number;
  sleepTimerMinutes: number;
  sleepTimerRemainingSeconds: number;
  gestureHud: MobileGestureHud;
  seekFlash: SeekFlash;
}

export interface PlaybackSourceDescriptor {
  kind: Exclude<PlayerKind, "none" | "embed">;
  url: string;
  embedFallbackUrl?: string;
}

export interface PlaybackSourceAttachment {
  kind: PlayerKind;
  detach: () => void;
  setQualityLevel?: (levelIndex: number) => void;
}

export interface PlaybackSourceAdapterHooks {
  onPhaseChange: (phase: PlaybackPhase) => void;
  onQualityOptionsChange?: (options: QualityOption[]) => void;
  onMetadataReady: () => void;
  onCanStart: () => void;
  onFatalError: (reason: string) => void;
  onRecovering?: (reason: string) => void;
}
