import { clearPlaybackRecoveryRecord } from "../../runtime/recovery/playback-recovery";
import type { PlaybackSourceAttachment, PlaybackSourceAdapterHooks, QualityOption } from "./types";
import { getHlsErrorText, type HlsErrorDataLike } from "./utils";

interface CommonAttachmentOptions {
  video: HTMLVideoElement;
  recoveryKey: string;
  startupTimeoutMs: number;
  hooks: PlaybackSourceAdapterHooks;
}

interface AttachHlsJsOptions extends CommonAttachmentOptions {
  url: string;
  resumeAt: number;
  onFallbackAlternative: (reason: string) => boolean;
  onFallbackEmbed: (reason: string) => boolean;
}

interface AttachSimpleSourceOptions extends CommonAttachmentOptions {
  url: string;
  playFn?: () => Promise<void> | void;
}

function normalizeHlsLevels(levels: Array<{ height: number; bitrate: number }>): QualityOption[] {
  return levels
    .map((level) => ({ height: level.height, bitrate: level.bitrate }))
    .filter((option) => option.height > 0);
}

export async function attachHlsJsSource(options: AttachHlsJsOptions): Promise<PlaybackSourceAttachment | null> {
  const HlsModule = await import("hls.js/light");
  const HlsCtor = HlsModule.default;
  if (!HlsCtor.isSupported()) {
    return null;
  }

  const { video, url, resumeAt, recoveryKey, startupTimeoutMs, hooks, onFallbackAlternative, onFallbackEmbed } = options;
  let detached = false;
  const hls = new HlsCtor({
    startPosition: resumeAt > 0 ? resumeAt : -1,
  });

  const startupTimer = window.setTimeout(() => {
    if (detached) return;
    if (onFallbackAlternative("Nguồn HLS không phản hồi.")) return;
    if (onFallbackEmbed("Nguồn HLS không phản hồi.")) return;
    hooks.onFatalError("Nguồn HLS không phản hồi.");
  }, startupTimeoutMs);

  hls.loadSource(url);
  hls.attachMedia(video);
  hooks.onPhaseChange("attaching");

  hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
    if (detached) return;
    window.clearTimeout(startupTimer);
    clearPlaybackRecoveryRecord(recoveryKey);
    hooks.onQualityOptionsChange?.(normalizeHlsLevels(hls.levels));
    hooks.onMetadataReady();
  });

  hls.on(HlsCtor.Events.ERROR, (_event: string, data: HlsErrorDataLike) => {
    if (detached) return;
    const detailText = getHlsErrorText(data);
    const errorType = String(data.type || "");

    if (data.details === "fragParsingError") {
      if (onFallbackAlternative(`Nguồn M3U8 hiện tại không tương thích: ${detailText}`)) return;
      if (onFallbackEmbed(`Nguồn M3U8 hiện tại không tương thích: ${detailText}`)) return;
      hooks.onFatalError(detailText);
      return;
    }

    if (!data.fatal) return;
    window.clearTimeout(startupTimer);

    if (errorType === HlsCtor.ErrorTypes.NETWORK_ERROR) {
      hooks.onRecovering?.(`Nguồn M3U8 bị gián đoạn mạng: ${detailText}`);
      try {
        hls.startLoad();
        return;
      } catch {
        // Fall through to fallback path.
      }
      if (onFallbackAlternative(`Nguồn M3U8 lỗi mạng: ${detailText}`)) return;
    }

    if (errorType === HlsCtor.ErrorTypes.MEDIA_ERROR) {
      hooks.onRecovering?.(`Nguồn M3U8 gặp lỗi giải mã: ${detailText}`);
      try {
        hls.recoverMediaError();
        return;
      } catch {
        // Fall through to fallback path.
      }
      if (onFallbackAlternative(`Nguồn M3U8 lỗi giải mã: ${detailText}`)) return;
    }

    if (onFallbackAlternative(`Nguồn M3U8 gặp lỗi: ${detailText}`)) return;
    if (onFallbackEmbed(`Nguồn M3U8 gặp lỗi: ${detailText}`)) return;
    hooks.onFatalError(detailText);
  });

  video.addEventListener("loadedmetadata", () => {
    if (detached) return;
    window.clearTimeout(startupTimer);
    clearPlaybackRecoveryRecord(recoveryKey);
    hooks.onMetadataReady();
  }, { once: true });

  video.addEventListener("canplay", () => {
    if (detached) return;
    hooks.onCanStart();
  }, { once: true });

  return {
    kind: "hls",
    detach() {
      detached = true;
      window.clearTimeout(startupTimer);
      hls.destroy();
    },
    setQualityLevel(levelIndex) {
      hls.currentLevel = levelIndex;
    },
  };
}

export function attachNativeHlsSource(options: AttachSimpleSourceOptions): PlaybackSourceAttachment {
  const { video, url, recoveryKey, hooks } = options;
  video.src = url;
  clearPlaybackRecoveryRecord(recoveryKey);
  hooks.onPhaseChange("attaching");
  video.addEventListener("loadedmetadata", hooks.onMetadataReady, { once: true });
  video.addEventListener("canplay", hooks.onCanStart, { once: true });

  return {
    kind: "hls",
    detach() {
      video.pause();
      video.removeAttribute("src");
      video.load();
    },
  };
}

export function attachDirectMediaSource(options: AttachSimpleSourceOptions): PlaybackSourceAttachment {
  const { video, url, recoveryKey, hooks } = options;
  video.src = url;
  clearPlaybackRecoveryRecord(recoveryKey);
  hooks.onPhaseChange("attaching");
  video.addEventListener("loadedmetadata", hooks.onMetadataReady, { once: true });
  video.addEventListener("canplay", hooks.onCanStart, { once: true });

  return {
    kind: "media",
    detach() {
      video.pause();
      video.removeAttribute("src");
      video.load();
    },
  };
}

export async function attachMpegTsSource(options: AttachSimpleSourceOptions): Promise<PlaybackSourceAttachment | null> {
  const { video, url, recoveryKey, hooks } = options;
  const mpegtsModule = await import("mpegts.js");
  const mpegts = mpegtsModule.default;
  if (!mpegts.getFeatureList().msePlayback) {
    hooks.onFatalError("Thiết bị không hỗ trợ phát MPEG-TS offline.");
    return null;
  }

  const player = mpegts.createPlayer({
    type: "mpegts",
    isLive: false,
    url,
  });

  player.attachMediaElement(video);
  player.load();
  clearPlaybackRecoveryRecord(recoveryKey);
  hooks.onPhaseChange("attaching");
  video.addEventListener("loadedmetadata", hooks.onMetadataReady, { once: true });
  video.addEventListener("canplay", hooks.onCanStart, { once: true });

  return {
    kind: "mpegts",
    detach() {
      player.destroy();
    },
  };
}
