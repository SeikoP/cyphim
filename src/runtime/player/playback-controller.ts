import Hls, { type ErrorData } from "hls.js";
import { isTauri } from "@tauri-apps/api/core";
import { getContinueWatching, onLibraryUpdated } from "../../services/library";
import type {
  MediaRuntimePlaybackRequest,
  RuntimePlayerContext,
  RuntimePlayerSnapshot,
  RuntimeProgressPayload,
  RuntimeQualityOption,
} from "../api/types";
import { TauriHlsLoader } from "./tauri-hls-loader";

interface RuntimeControllerBridge {
  openPlayback: (request: MediaRuntimePlaybackRequest) => Promise<Awaited<ReturnType<typeof import("../api/runtime-api").mediaRuntime.openPlayback>>>;
  reportPlaybackPosition: (payload: RuntimeProgressPayload) => Promise<void>;
  startOfflineDownload: (request: {
    mediaId: string;
    movieSlug: string;
    movieName: string;
    episodeName: string;
    episodeSlug?: string;
    posterUrl?: string;
    sourceUrl: string;
    preferredKind?: "hls" | "media";
  }) => Promise<{ savedPath: string }>;
}

const STARTUP_GUARD_MS = 30000;
const STARTUP_BACKWARD_TOLERANCE_SECONDS = 20;
const ESTIMATED_DELAY_MS = 8000;

function normalizePlayerTime(value: number): number {
  if (!isFinite(value) || value <= 0) return 0;
  if (value > 172800) return Math.floor(value / 1000);
  return Math.floor(value);
}

function getNumericTime(input: unknown): number | undefined {
  if (typeof input === "number") {
    const normalized = normalizePlayerTime(input);
    return normalized > 0 ? normalized : undefined;
  }

  if (typeof input === "string") {
    const maybeNumber = Number(input);
    if (!Number.isNaN(maybeNumber)) {
      const normalized = normalizePlayerTime(maybeNumber);
      return normalized > 0 ? normalized : undefined;
    }

    try {
      const parsed = JSON.parse(input) as unknown;
      return extractPlayerTime(parsed);
    } catch {
      return undefined;
    }
  }

  return undefined;
}

function extractPlayerTime(payload: unknown): number | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const data = payload as Record<string, unknown>;

  for (const key of ["position", "currentTime", "time", "seekTime", "played"]) {
    const parsed = getNumericTime(data[key]);
    if (parsed !== undefined) return parsed;
  }

  for (const key of ["data", "payload", "player", "event", "detail"]) {
    const parsed = extractPlayerTime(data[key]);
    if (parsed !== undefined) return parsed;
  }

  return undefined;
}

function buildEmbedUrl(url: string, seconds: number): string {
  if (!url) return "";
  const safeSeconds = Math.max(0, Math.floor(seconds));
  if (safeSeconds <= 0) return url;

  try {
    const parsedUrl = new URL(url);
    parsedUrl.searchParams.set("start", String(safeSeconds));
    parsedUrl.searchParams.set("t", String(safeSeconds));
    parsedUrl.searchParams.set("time", String(safeSeconds));
    parsedUrl.searchParams.set("cyphimResume", String(safeSeconds));
    return parsedUrl.toString();
  } catch {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}start=${safeSeconds}&t=${safeSeconds}&time=${safeSeconds}`;
  }
}

function isLikelyBlockedNetworkError(data: ErrorData, streamUrl: string): boolean {
  const errorText = String(data.error ?? "").toLowerCase();
  const responseCode = typeof data.response?.code === "number" ? data.response.code : undefined;

  if (responseCode === 0) return true;
  if (errorText.includes("status 0")) return true;
  if (errorText.includes("network error")) return true;

  return streamUrl.startsWith("http://");
}

function extractHlsErrorText(data: ErrorData): string {
  const rawError = (data as { error?: unknown }).error;
  if (typeof rawError === "string" && rawError.trim()) {
    return rawError.trim();
  }
  const response = data.response as { text?: unknown; code?: unknown } | undefined;
  if (response && typeof response.text === "string" && response.text.trim()) {
    return response.text.trim();
  }
  if (response && typeof response.code === "number") {
    return `HTTP ${response.code}`;
  }
  return "";
}

type SnapshotListener = (snapshot: RuntimePlayerSnapshot) => void;

export class RuntimePlaybackController {
  private readonly request: MediaRuntimePlaybackRequest;
  private readonly runtime: RuntimeControllerBridge;
  private context: RuntimePlayerContext;
  private snapshot: RuntimePlayerSnapshot = {
    session: null,
    embedUrl: "",
    error: null,
    offlineMessage: null,
    isDownloadingOffline: false,
    cloudSyncedAt: null,
    qualityOptions: [],
    selectedQualityLevel: -1,
  };
  private listeners = new Set<SnapshotListener>();
  private hls: Hls | null = null;
  private video: HTMLVideoElement | null = null;
  private cleanupSession: (() => void) | undefined;
  private libraryUnsubscribe: (() => void) | undefined;
  private persistTimer: number | null = null;
  private cloudBadgeTimer: number | null = null;
  private currentTime = 0;
  private prevPersistedTime = 0;
  private lastTickAt = 0;
  private lastSyncedSecond = 0;
  private hasDirectSignal = false;
  private lastDirectSignalAt = 0;
  private sessionStartedAt = 0;
  private authoritativeStart = 0;
  private progressSource: "direct" | "estimated" = "estimated";
  private estimatedStarted = false;
  private disposed = false;
  private boundTimeUpdate?: () => void;

  constructor(runtime: RuntimeControllerBridge, request: MediaRuntimePlaybackRequest, context: RuntimePlayerContext) {
    this.runtime = runtime;
    this.request = request;
    this.context = context;
  }

  getSnapshot(): RuntimePlayerSnapshot {
    return this.snapshot;
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch?: Partial<RuntimePlayerSnapshot>) {
    if (patch) {
      this.snapshot = { ...this.snapshot, ...patch };
    }
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  updateContext(context: RuntimePlayerContext) {
    this.context = context;
  }

  async open(): Promise<void> {
    const session = await this.runtime.openPlayback(this.request);
    if (this.disposed) {
      session.cleanup?.();
      return;
    }

    this.cleanupSession = session.cleanup;
    this.currentTime = session.resumeAt;
    this.prevPersistedTime = session.resumeAt;
    this.lastSyncedSecond = session.resumeAt;
    this.lastTickAt = Date.now();
    this.sessionStartedAt = Date.now();
    this.authoritativeStart = session.resumeAt;
    this.progressSource = "estimated";
    this.hasDirectSignal = false;
    this.lastDirectSignalAt = 0;
    this.estimatedStarted = false;

    this.emit({
      session,
      embedUrl: session.streamKind === "embed" ? buildEmbedUrl(session.streamUrl, session.resumeAt) : "",
      error: null,
      qualityOptions: [],
      selectedQualityLevel: -1,
    });

    this.installLibrarySync();
    this.startPersistLoop();
    await this.attachCurrentSession();
  }

  private installLibrarySync() {
    this.libraryUnsubscribe?.();
    this.libraryUnsubscribe = onLibraryUpdated(() => {
      const updatedItem = getContinueWatching().find(
        (item) => item.movieSlug === this.request.movieSlug && item.episodeName === this.request.episodeName
      );
      if (updatedItem && updatedItem.currentTime > this.currentTime + 5) {
        this.currentTime = updatedItem.currentTime;
        this.authoritativeStart = updatedItem.currentTime;
        this.lastTickAt = Date.now();
      }
    });
  }

  private startPersistLoop() {
    if (this.persistTimer) {
      window.clearInterval(this.persistTimer);
    }

    const persist = () => {
      const currentTime = Math.max(0, Math.floor(this.currentTime));
      const seekJump = Math.abs(currentTime - this.prevPersistedTime) >= 15;
      const normalTick = Math.abs(currentTime - this.lastSyncedSecond) >= 5;
      const shouldSyncCloud = seekJump || normalTick;

      const payload: RuntimeProgressPayload = {
        mediaId: this.request.mediaId,
        movieSlug: this.request.movieSlug,
        movieName: this.request.movieName,
        posterUrl: this.request.posterUrl,
        episodeName: this.request.episodeName,
        episodeSlug: this.request.episodeSlug,
        embedUrl: this.request.sources.embedUrl,
        hlsUrl: this.request.sources.hlsUrl,
        mediaUrl: this.request.sources.mediaUrl,
        currentTime,
        duration: this.video?.duration && isFinite(this.video.duration) ? this.video.duration : 0,
        progressSource: this.progressSource,
        subtitleLangUsed: this.context.subtitleLangUsed,
        qualityWatched: this.getQualityLabel(),
        deviceName: this.context.deviceName,
        syncCloud: shouldSyncCloud,
      };

      void this.runtime.reportPlaybackPosition(payload).then(() => {
        if (shouldSyncCloud) {
          this.lastSyncedSecond = currentTime;
          this.emit({ cloudSyncedAt: Date.now() });
          if (this.cloudBadgeTimer) window.clearTimeout(this.cloudBadgeTimer);
          this.cloudBadgeTimer = window.setTimeout(() => this.emit({ cloudSyncedAt: null }), 4000);
        }
      }).catch(() => {
        // swallow runtime persistence failures
      });

      this.prevPersistedTime = currentTime;
    };

    persist();
    this.persistTimer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.max(0, Math.floor((now - this.lastTickAt) / 1000));
      this.lastTickAt = now;

      if (document.visibilityState !== "visible") return;
      if (elapsed === 0) {
        persist();
        return;
      }

      const directSignalIsFresh = this.hasDirectSignal && now - this.lastDirectSignalAt < 15000;
      if (!directSignalIsFresh) {
        const delayPassed = now - this.sessionStartedAt >= ESTIMATED_DELAY_MS;
        if (delayPassed) {
          this.estimatedStarted = true;
        }
        if (this.estimatedStarted) {
          this.currentTime += elapsed;
          this.progressSource = "estimated";
        }
      }

      persist();
    }, 5000);
  }

  private async attachCurrentSession(): Promise<void> {
    const session = this.snapshot.session;
    if (!session || !this.video) return;

    if (session.streamKind === "embed") {
      return;
    }

    if (session.streamKind === "media") {
      this.video.src = session.streamUrl;
      this.video.currentTime = session.resumeAt;
      this.installVideoTimeTracking();
      await this.video.play();
      return;
    }

    if (Hls.isSupported()) {
      const hls = new Hls({
        startPosition: session.resumeAt,
        ...(isTauri() ? { loader: TauriHlsLoader } : {}),
      });
      this.hls = hls;
      hls.loadSource(session.streamUrl);
      hls.attachMedia(this.video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        const qualityOptions: RuntimeQualityOption[] = hls.levels
          .map((level) => ({ height: level.height, bitrate: level.bitrate }))
          .filter((option) => option.height);
        this.emit({ qualityOptions, selectedQualityLevel: -1 });
        void this.video?.play();
      });
      hls.on(Hls.Events.ERROR, (_event: string, data: ErrorData) => {
        if (!data.fatal) return;
        const cause = extractHlsErrorText(data);
        if (data.details === "manifestLoadError" && session.isOffline) {
          this.emit({
            error: "Không đọc được manifest offline. Tệp tải về có thể chưa đầy đủ hoặc nguồn không hỗ trợ lưu HLS offline đúng chuẩn. Hãy xóa bản tải và tải lại.",
          });
          return;
        }
        if (data.details === "manifestLoadError" && isLikelyBlockedNetworkError(data, session.streamUrl)) {
          this.emit({
            error: cause
              ? `Không tải được manifest HLS từ nguồn phát (${cause}). Server có thể chặn anti-hotlink (Origin/Referer/Cookie).`
              : "Không tải được manifest HLS từ nguồn phát. Server có thể đang chặn request từ ứng dụng, không cho CORS, hoặc chỉ trả stream qua HTTP bị WebView chặn.",
          });
          return;
        }
        const detailSuffix = cause ? ` (${cause})` : "";
        this.emit({ error: `Lỗi phát video: ${data.details}${detailSuffix}` });
      });
      this.installVideoTimeTracking();
      return;
    }

    if (this.video.canPlayType("application/vnd.apple.mpegurl")) {
      this.video.src = session.streamUrl;
      this.video.currentTime = session.resumeAt;
      this.installVideoTimeTracking();
      await this.video.play();
      return;
    }

    this.emit({ error: "Trình duyệt không hỗ trợ phát stream này." });
  }

  private installVideoTimeTracking() {
    if (!this.video) return;
    this.boundTimeUpdate?.();
    const handler = () => {
      if (!this.video || !isFinite(this.video.currentTime) || this.video.currentTime <= 0) return;
      const now = Date.now();
      this.currentTime = this.video.currentTime;
      this.hasDirectSignal = true;
      this.estimatedStarted = true;
      this.progressSource = "direct";
      this.lastDirectSignalAt = now;
      this.lastTickAt = now;
    };
    this.video.addEventListener("timeupdate", handler);
    this.boundTimeUpdate = () => this.video?.removeEventListener("timeupdate", handler);
  }

  attachVideoElement(video: HTMLVideoElement | null) {
    if (this.video === video) return;
    this.detachVideoElement();
    this.video = video;
    if (this.video && this.snapshot.session) {
      void this.attachCurrentSession().catch((error) => {
        this.emit({ error: error instanceof Error ? error.message : "Không thể gắn runtime stream vào player." });
      });
    }
  }

  detachVideoElement() {
    this.boundTimeUpdate?.();
    this.boundTimeUpdate = undefined;
    this.hls?.destroy();
    this.hls = null;
    if (this.video) {
      this.video.removeAttribute("src");
      this.video.load();
    }
    this.video = null;
  }

  handleEmbedMessage(data: unknown) {
    const timeFromMessage = extractPlayerTime(data);
    if (timeFromMessage === undefined) return;

    const now = Date.now();
    const isStartupPhase = now - this.sessionStartedAt < STARTUP_GUARD_MS;
    if (isStartupPhase) {
      const minimumExpected = Math.max(0, this.authoritativeStart - STARTUP_BACKWARD_TOLERANCE_SECONDS);
      if (timeFromMessage < minimumExpected) {
        return;
      }
    }

    this.currentTime = timeFromMessage;
    this.hasDirectSignal = true;
    this.estimatedStarted = true;
    this.progressSource = "direct";
    this.lastDirectSignalAt = now;
    this.lastTickAt = now;
  }

  setQualityLevel(levelIndex: number) {
    if (!this.hls) return;
    this.hls.currentLevel = levelIndex;
    this.emit({ selectedQualityLevel: levelIndex });
  }

  async downloadOffline(): Promise<string> {
    const sourceUrl = this.request.sources.hlsUrl || this.request.sources.mediaUrl;
    if (!sourceUrl) {
      throw new Error("Server hiện tại không hỗ trợ tải offline trực tiếp.");
    }

    this.emit({ isDownloadingOffline: true, offlineMessage: "Media runtime đang tải phim về thiết bị..." });
    try {
      const result = await this.runtime.startOfflineDownload({
        mediaId: this.request.mediaId,
        movieSlug: this.request.movieSlug,
        movieName: this.request.movieName,
        episodeName: this.request.episodeName,
        episodeSlug: this.request.episodeSlug,
        posterUrl: this.request.posterUrl,
        sourceUrl,
        preferredKind: this.request.sources.hlsUrl ? "hls" : "media",
      });
      this.emit({ offlineMessage: `Đã tải xong: ${result.savedPath}` });
      return result.savedPath;
    } finally {
      this.emit({ isDownloadingOffline: false });
    }
  }

  private getQualityLabel(): string {
    const selected = this.snapshot.selectedQualityLevel;
    const option = selected >= 0 ? this.snapshot.qualityOptions[selected] : undefined;
    if (option?.height) {
      return `${option.height}p`;
    }
    return this.context.defaultQualityLabel || "auto";
  }

  async dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.persistTimer) window.clearInterval(this.persistTimer);
    if (this.cloudBadgeTimer) window.clearTimeout(this.cloudBadgeTimer);
    this.libraryUnsubscribe?.();
    this.libraryUnsubscribe = undefined;
    const duration = this.video?.duration && isFinite(this.video.duration) ? this.video.duration : 0;
    await this.runtime.reportPlaybackPosition({
      mediaId: this.request.mediaId,
      movieSlug: this.request.movieSlug,
      movieName: this.request.movieName,
      posterUrl: this.request.posterUrl,
      episodeName: this.request.episodeName,
      episodeSlug: this.request.episodeSlug,
      embedUrl: this.request.sources.embedUrl,
      hlsUrl: this.request.sources.hlsUrl,
      mediaUrl: this.request.sources.mediaUrl,
      currentTime: Math.floor(this.currentTime),
      duration,
      progressSource: this.progressSource,
      subtitleLangUsed: this.context.subtitleLangUsed,
      qualityWatched: this.getQualityLabel(),
      deviceName: this.context.deviceName,
      syncCloud: true,
    }).catch(() => {
      // swallow
    });
    this.detachVideoElement();
    this.cleanupSession?.();
    this.cleanupSession = undefined;
  }
}
