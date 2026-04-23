import { invoke, isTauri } from "@tauri-apps/api/core";
import Hls, { type ErrorData } from "hls.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSettings } from "../contexts/SettingsContext";
import { decodeUnicode, getMovieDetail } from "../services/api";
import { cloudUpsertWatchHistory } from "../services/cloud";
import { getContinueWatching, onLibraryUpdated, upsertContinueWatching } from "../services/library";
import { beginOfflineDownload, completeOfflineDownload, failOfflineDownload, updateOfflineDownload } from "../services/offline-downloads";
import type { EpisodeItem } from "../types/movie";

const STARTUP_GUARD_MS = 30000;
const STARTUP_BACKWARD_TOLERANCE_SECONDS = 20;
// Sau bao lâu (ms) kể từ khi page load mà chưa nhận tín hiệu nào từ embed,
// thì mới bắt đầu ước lượng thời gian theo wall-clock (video đã bắt đầu phát).
const ESTIMATED_DELAY_MS = 8000;

function normalizePlayerTime(value: number): number {
  if (!isFinite(value) || value <= 0) return 0;
  // Một số embed gửi milliseconds thay vì seconds.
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

  const directKeys = ["position", "currentTime", "time", "seekTime", "played"];
  for (const key of directKeys) {
    const parsed = getNumericTime(data[key]);
    if (parsed !== undefined) return parsed;
  }

  const nestedKeys = ["data", "payload", "player", "event", "detail"];
  for (const key of nestedKeys) {
    const parsed = extractPlayerTime(data[key]);
    if (parsed !== undefined) return parsed;
  }

  return undefined;
}

function buildEmbedSrc(url: string, seconds: number): string {
  if (!url) return "";
  const safeSeconds = Math.max(0, Math.floor(seconds));
  if (safeSeconds <= 0) return url;

  try {
    const parsedUrl = new URL(url);
    // Gửi nhiều key để tăng khả năng tương thích giữa các embed provider.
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

function replaceOfflineUriAttribute(line: string, manifestUrl: string): string {
  const marker = 'URI="';
  const start = line.indexOf(marker);
  if (start === -1) return line;
  const valueStart = start + marker.length;
  const valueEnd = line.indexOf('"', valueStart);
  if (valueEnd === -1) return line;

  const originalUri = line.slice(valueStart, valueEnd).trim();
  if (!originalUri || originalUri.startsWith("http://") || originalUri.startsWith("https://") || originalUri.startsWith("blob:")) {
    return line;
  }

  try {
    const absoluteUri = new URL(originalUri, manifestUrl).toString();
    return `${line.slice(0, valueStart)}${absoluteUri}${line.slice(valueEnd)}`;
  } catch {
    return line;
  }
}

async function createOfflineHlsBlobUrl(manifestUrl: string): Promise<string> {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Không tải được manifest offline (HTTP ${response.status}).`);
  }

  const content = await response.text();
  const rewritten = content
    .split(/\r?\n/)
    .map((rawLine) => {
      const line = rawLine.trim();
      if (!line) return "";
      if (line.startsWith("#")) {
        return line.includes('URI="') ? replaceOfflineUriAttribute(line, manifestUrl) : line;
      }
      if (line.startsWith("http://") || line.startsWith("https://") || line.startsWith("blob:")) {
        return line;
      }
      try {
        return new URL(line, manifestUrl).toString();
      } catch {
        return line;
      }
    })
    .join("\n");

  return URL.createObjectURL(new Blob([rewritten], { type: "application/vnd.apple.mpegurl" }));
}

function getDeviceName(): string {
  try {
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) return "Android";
    if (/Windows/i.test(ua)) return "Windows";
    if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
    if (/Linux/i.test(ua)) return "Linux";
    return "Unknown";
  }
  catch {
    return "Unknown";
  }
}

export function PlayerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, updateVolume } = useSettings();

  const embedUrl = searchParams.get("embedUrl") || "";
  const m3u8Url = searchParams.get("m3u8Url") || "";
  const mediaUrl = searchParams.get("mediaUrl") || "";
  const resumeAt = Number(searchParams.get("resumeAt") || "0");
  const movieSlug = searchParams.get("movieSlug") || "unknown";
  const episodeName = searchParams.get("episodeName") || "tap-1";
  const episodeSlug = searchParams.get("episodeSlug") || "";
  const serverName = searchParams.get("serverName") || "";
  const movieName = searchParams.get("movieName") || movieSlug;
  const posterUrl = searchParams.get("posterUrl") || "";
  const autoDownload = searchParams.get("autoDownload") === "true";

  const [playerError, setPlayerError] = useState<string | null>(null);
  const [resolvedEmbedUrl, setResolvedEmbedUrl] = useState(embedUrl);
  const [resolvedM3u8Url, setResolvedM3u8Url] = useState(m3u8Url);
  const [resolvedMediaUrl, setResolvedMediaUrl] = useState(mediaUrl);
  const [initialResumeSeconds, setInitialResumeSeconds] = useState(0);
  const [isResolvingSource, setIsResolvingSource] = useState(false);
  const [availableServers, setAvailableServers] = useState<Array<{ name: string; items: EpisodeItem[] }>>([]);
  const [resolvedServerName, setResolvedServerName] = useState(serverName);
  const [autoplayCountdown, setAutoplayCountdown] = useState(0);
  const [hlsQualities, setHlsQualities] = useState<{ height: number; bitrate?: number }[]>([]);
  const [selectedQualityLevel, setSelectedQualityLevel] = useState(-1);
  const [isDownloadingOffline, setIsDownloadingOffline] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const autoDownloadTriggeredRef = useRef(false);
  const deviceName = useMemo(() => getDeviceName(), []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsInstanceRef = useRef<Hls | null>(null);
  const [nextEpisode, setNextEpisode] = useState<EpisodeItem | null>(null);

  const storageKey = useMemo(() => `progress_${movieSlug}_${episodeName}`, [movieSlug, episodeName]);
  const effectivePosterUrl = useMemo(() => {
    if (posterUrl) return posterUrl;
    const existing = getContinueWatching().find((item) => item.movieSlug === movieSlug && item.posterUrl);
    return existing?.posterUrl || "";
  }, [movieSlug, posterUrl]);
  const currentTimeRef = useRef(0);
  const prevPersistedTimeRef = useRef(0);
  const lastTickRef = useRef(0);
  const lastSyncedSecondRef = useRef(0);
  const [cloudSyncedAt, setCloudSyncedAt] = useState<number | null>(null);
  const hasDirectSignalRef = useRef(false);
  const lastDirectSignalAtRef = useRef(0);
  const sessionStartedAtRef = useRef(0);
  const authoritativeStartRef = useRef(0);
  const progressSourceRef = useRef<"direct" | "estimated">("estimated");
  // Chỉ bắt đầu ước lượng wall-clock sau ESTIMATED_DELAY_MS để bỏ qua thời gian loading embed.
  const estimatedStartedRef = useRef(false);

  // Tự tắt nhãn "Đã đồng bộ cloud" sau 4 giây.
  useEffect(() => {
    if (!cloudSyncedAt) return;
    const timer = window.setTimeout(() => setCloudSyncedAt(null), 4000);
    return () => window.clearTimeout(timer);
  }, [cloudSyncedAt]);

  useEffect(() => {
    setResolvedEmbedUrl(embedUrl);
    setResolvedM3u8Url(m3u8Url);
    setResolvedMediaUrl(mediaUrl);
    setResolvedServerName(serverName);
    setPlayerError(null);
  }, [embedUrl, m3u8Url, mediaUrl, serverName]);

  useEffect(() => {
    let cancelled = false;

    async function resolveLatestEpisodeSource() {
      // Nếu route đã có nguồn phát trực tiếp (embed/m3u8/media), giữ nguyên và không resolve lại.
      // Điều này đặc biệt quan trọng cho playback offline với m3u8 local.
      if (embedUrl || m3u8Url || mediaUrl) return;
      if (!movieSlug || movieSlug === "unknown") return;
      setIsResolvingSource(true);

      try {
        const detail = await getMovieDetail(movieSlug);
        const normalizedServers = detail.episodes
          .map((server, index) => {
            const items = Array.isArray(server.items)
              ? server.items
              : Array.isArray(server.server_data)
                ? server.server_data
                : [];
            return {
              name: decodeUnicode(server.server_name || `Server ${index + 1}`),
              items
            };
          })
          .filter((server) => server.items.length > 0);

        const preferredServer = normalizedServers.find((server) => server.name === decodeUnicode(serverName || ""));
        const searchOrder = preferredServer ? [preferredServer, ...normalizedServers.filter((server) => server !== preferredServer)] : normalizedServers;

        let selectedServer: { name: string; items: EpisodeItem[] } | undefined;
        let selectedEpisode: EpisodeItem | undefined;

        for (const server of searchOrder) {
          const bySlug = episodeSlug
            ? server.items.find((ep) => ep.slug === episodeSlug && (ep.link_embed || ep.link_m3u8))
            : undefined;
          const byName = server.items.find((ep) => ep.name === episodeName && (ep.link_embed || ep.link_m3u8));
          const found = bySlug || byName;
          if (found && (found.link_embed || found.link_m3u8)) {
            selectedServer = server;
            selectedEpisode = found;
            break;
          }
        }

        if (!selectedServer || !selectedEpisode) {
          for (const server of searchOrder) {
            const firstPlayable = server.items.find((ep) => ep.link_embed || ep.link_m3u8);
            if (firstPlayable && (firstPlayable.link_embed || firstPlayable.link_m3u8)) {
              selectedServer = server;
              selectedEpisode = firstPlayable;
              break;
            }
          }
        }

        if (!cancelled) {
          setAvailableServers(normalizedServers);
        }

        if (!cancelled && selectedEpisode?.link_embed) {
          setResolvedEmbedUrl(selectedEpisode.link_embed);
          setResolvedM3u8Url(selectedEpisode.link_m3u8 || "");
          setResolvedServerName(selectedServer?.name || "");
        } else if (!cancelled && selectedEpisode?.link_m3u8) {
          setResolvedEmbedUrl("");
          setResolvedM3u8Url(selectedEpisode.link_m3u8);
          setResolvedServerName(selectedServer?.name || "");
        }
      } catch {
        // Giữ nguyên embed hiện tại nếu API detail thất bại.
      } finally {
        if (!cancelled) setIsResolvingSource(false);
      }
    }

    resolveLatestEpisodeSource();
    return () => {
      cancelled = true;
    };
  }, [embedUrl, episodeName, episodeSlug, m3u8Url, mediaUrl, movieSlug, serverName]);

  const currentServer = useMemo(() => {
    if (!availableServers.length) return undefined;
    return availableServers.find((server) => server.name === resolvedServerName) || availableServers[0];
  }, [availableServers, resolvedServerName]);

  const currentQualityLabel = useMemo(() => {
    if (selectedQualityLevel >= 0 && hlsQualities[selectedQualityLevel]?.height) {
      return `${hlsQualities[selectedQualityLevel].height}p`;
    }
    return settings.quality || "auto";
  }, [hlsQualities, selectedQualityLevel, settings.quality]);

  const jumpToEpisode = useCallback((targetEpisode: EpisodeItem, targetServerName: string) => {
    if (!targetEpisode.link_embed && !targetEpisode.link_m3u8) return;
    const next = new URLSearchParams(searchParams);
    next.set("embedUrl", targetEpisode.link_embed || "");
    next.set("m3u8Url", targetEpisode.link_m3u8 || "");
    next.set("episodeName", targetEpisode.name);
    next.set("episodeSlug", targetEpisode.slug || "");
    next.set("serverName", targetServerName);

    const nextStorageKey = `progress_${movieSlug}_${targetEpisode.name}`;
    const saved = Number(localStorage.getItem(nextStorageKey) || "0");
    next.set("resumeAt", String(saved > 0 ? saved : 0));
    setSearchParams(next);
  }, [movieSlug, searchParams, setSearchParams]);

  const onChangeServer = (targetName: string) => {
    const targetServer = availableServers.find((server) => server.name === targetName);
    if (!targetServer) return;
    const playable = targetServer.items.find((ep) => ep.link_embed || ep.link_m3u8);
    if (!playable) return;
    jumpToEpisode(playable, targetName);
  };

  useEffect(() => {
    if (!resolvedEmbedUrl && !resolvedM3u8Url) return;

    // Đọc từ continue watching (đã được sync với cloud) thay vì localStorage trực tiếp
    const continueWatchingItems = getContinueWatching();
    const savedItem = continueWatchingItems.find(
      (item) => item.movieSlug === movieSlug && item.episodeName === episodeName
    );

    // Fallback to localStorage if not found in continue watching
    const localStorageSaved = Number(localStorage.getItem(storageKey) || "0");
    const cloudTime = savedItem?.currentTime || 0;

    // Ưu tiên thời gian từ cloud nếu lớn hơn localStorage
    const baseTime = Math.max(cloudTime, localStorageSaved, resumeAt, 0);

    currentTimeRef.current = baseTime;
    setInitialResumeSeconds(baseTime);
    lastSyncedSecondRef.current = baseTime;
    lastTickRef.current = Date.now();
    sessionStartedAtRef.current = Date.now();
    authoritativeStartRef.current = baseTime;
    progressSourceRef.current = "estimated";
    hasDirectSignalRef.current = false;
    lastDirectSignalAtRef.current = 0;
    estimatedStartedRef.current = false;

    // Lắng nghe library updates (khi cloud sync xong) để cập nhật resume time
    const unsubscribe = onLibraryUpdated(() => {
      const updatedItems = getContinueWatching();
      const updatedItem = updatedItems.find(
        (item) => item.movieSlug === movieSlug && item.episodeName === episodeName
      );

      if (updatedItem && updatedItem.currentTime > currentTimeRef.current + 5) {
        // Đồng bộ tiến độ mới hơn từ cloud để thiết bị khác bắt kịp gần realtime.
        currentTimeRef.current = updatedItem.currentTime;
        authoritativeStartRef.current = updatedItem.currentTime;
        lastTickRef.current = Date.now();
      }
    });

    const persist = () => {
      const currentTime = Math.max(0, Math.floor(currentTimeRef.current));
      localStorage.setItem(storageKey, String(currentTime));

      const watchItem = {
        movieSlug,
        movieName,
        posterUrl: effectivePosterUrl,
        episodeName,
        episodeSlug,
        embedUrl: resolvedEmbedUrl || resolvedMediaUrl,
        m3u8Url: resolvedM3u8Url || "",
        currentTime,
        duration: 0,
        progressSource: progressSourceRef.current,
        subtitleLangUsed: settings.subtitle_lang,
        qualityWatched: currentQualityLabel,
        deviceName,
        updatedAt: Date.now()
      };

      // Luôn cập nhật localStorage continue watching mỗi 5s để không mất dữ liệu khi đóng app đột ngột.
      upsertContinueWatching(watchItem, { forceKeep: true });

      // Sync cloud sớm hơn để các thiết bị khác nhận timestamp mới gần realtime.
      const seekJump = Math.abs(currentTime - prevPersistedTimeRef.current) >= 15;
      const normalTick = Math.abs(currentTime - lastSyncedSecondRef.current) >= 5;
      if (seekJump || normalTick) {
        cloudUpsertWatchHistory(watchItem).then(() => {
          setCloudSyncedAt(Date.now());
        }).catch(() => {
          // Không chặn trải nghiệm nếu cloud lỗi.
        });
        lastSyncedSecondRef.current = currentTime;
      }
      prevPersistedTimeRef.current = currentTime;
    };

    persist();

    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.max(0, Math.floor((now - lastTickRef.current) / 1000));
      lastTickRef.current = now;

      if (document.visibilityState !== "visible") return;
      if (elapsed === 0) {
        persist();
        return;
      }

      const directSignalIsFresh = hasDirectSignalRef.current && now - lastDirectSignalAtRef.current < 15000;

      // Nếu đang nhận tín hiệu thời gian thật từ embed, không cộng dồn thủ công để tránh lệch.
      if (!directSignalIsFresh) {
        // Chỉ ước lượng sau ESTIMATED_DELAY_MS để bỏ qua thời gian loading/buffering ban đầu.
        const delayPassed = now - sessionStartedAtRef.current >= ESTIMATED_DELAY_MS;
        if (delayPassed) {
          estimatedStartedRef.current = true;
        }
        if (estimatedStartedRef.current) {
          currentTimeRef.current += elapsed;
          progressSourceRef.current = "estimated";
        }
      }

      persist();
    }, 5000);

    return () => {
      unsubscribe();
      window.clearInterval(timer);
      const finalWatchItem = {
        movieSlug,
        movieName,
        posterUrl: effectivePosterUrl,
        episodeName,
        episodeSlug,
        embedUrl: resolvedEmbedUrl || resolvedMediaUrl,
        m3u8Url: resolvedM3u8Url || "",
        currentTime: Math.floor(currentTimeRef.current),
        duration: 0,
        progressSource: progressSourceRef.current,
        subtitleLangUsed: settings.subtitle_lang,
        qualityWatched: currentQualityLabel,
        deviceName,
        updatedAt: Date.now()
      };
      upsertContinueWatching(finalWatchItem, { forceKeep: true });
      cloudUpsertWatchHistory(finalWatchItem).catch(() => {
        // Không chặn trải nghiệm nếu cloud lỗi.
      });
    };
  }, [currentQualityLabel, deviceName, effectivePosterUrl, episodeName, episodeSlug, movieName, movieSlug, resolvedEmbedUrl, resolvedM3u8Url, resolvedMediaUrl, resumeAt, settings.subtitle_lang, storageKey]);

  // HLS player cho m3u8 trực tiếp
  useEffect(() => {
    if (!resolvedM3u8Url || resolvedEmbedUrl) return;
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;
    let blobManifestUrl = "";

    const setupHls = async () => {
      if (Hls.isSupported()) {
        const sourceUrl = resolvedM3u8Url.startsWith("http://asset.localhost")
          ? await createOfflineHlsBlobUrl(resolvedM3u8Url)
          : resolvedM3u8Url;
        if (sourceUrl.startsWith("blob:")) {
          blobManifestUrl = sourceUrl;
        }
        hls = new Hls({ startPosition: initialResumeSeconds || resumeAt });
        hlsInstanceRef.current = hls;
        hls.loadSource(sourceUrl);
        hls.attachMedia(video);

        // Extract available quality levels when manifest loads
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          const qualityLevels = hls
            ?.levels.map((level) => ({ height: level.height, bitrate: level.bitrate }))
            .filter((q) => q.height) || [];
          setHlsQualities(qualityLevels);
          setSelectedQualityLevel(-1); // -1 means auto
          void video.play();
        });

        hls.on(Hls.Events.ERROR, (_event: string, data: ErrorData) => {
          if (data.fatal) {
            if (data.details === "manifestLoadError" && resolvedM3u8Url.startsWith("http://asset.localhost")) {
              console.error("Offline manifest load error", {
                manifestUrl: resolvedM3u8Url,
                hlsError: data,
              });
              setPlayerError("Không đọc được manifest offline. Tệp tải về có thể chưa đầy đủ hoặc nguồn không hỗ trợ lưu HLS offline đúng chuẩn. Hãy xóa bản tải và tải lại.");
              return;
            }
            const detailSuffix = data.error ? ` (${data.error})` : "";
            setPlayerError(`Lỗi phát video: ${data.details}${detailSuffix}`);
          }
        });
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        // Native HLS (Safari/WebKit)
        video.src = resolvedM3u8Url;
        video.currentTime = initialResumeSeconds || resumeAt;
        void video.play();
      } else {
        setPlayerError("Trình duyệt không hỗ trợ phát m3u8.");
      }
    };

    setupHls().catch((error) => {
      setPlayerError(error instanceof Error ? error.message : "Không thể chuẩn bị manifest offline.");
    });

    return () => {
      hls?.destroy();
      hlsInstanceRef.current = null;
      if (blobManifestUrl) {
        URL.revokeObjectURL(blobManifestUrl);
      }
    };
  }, [resolvedM3u8Url, resolvedEmbedUrl, initialResumeSeconds, resumeAt]);

  useEffect(() => {
    if (!resolvedMediaUrl || resolvedEmbedUrl || resolvedM3u8Url) return;
    const video = videoRef.current;
    if (!video) return;

    video.src = resolvedMediaUrl;
    video.currentTime = initialResumeSeconds || resumeAt;
    void video.play();

    return () => {
      video.removeAttribute("src");
      video.load();
    };
  }, [resolvedEmbedUrl, resolvedM3u8Url, resolvedMediaUrl, initialResumeSeconds, resumeAt]);

  // Tracking thời gian từ video tag (m3u8)
  useEffect(() => {
    if ((!resolvedM3u8Url && !resolvedMediaUrl) || resolvedEmbedUrl) return;
    const video = videoRef.current;
    if (!video) return;

    const onTimeUpdate = () => {
      if (!isFinite(video.currentTime) || video.currentTime <= 0) return;
      const now = Date.now();
      currentTimeRef.current = video.currentTime;
      hasDirectSignalRef.current = true;
      estimatedStartedRef.current = true;
      progressSourceRef.current = "direct";
      lastDirectSignalAtRef.current = now;
      lastTickRef.current = now;
    };

    video.addEventListener("timeupdate", onTimeUpdate);
    return () => video.removeEventListener("timeupdate", onTimeUpdate);
  }, [resolvedM3u8Url, resolvedEmbedUrl, resolvedMediaUrl]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const timeFromMessage = extractPlayerTime(event.data);
      if (timeFromMessage === undefined) return;

      const now = Date.now();

      // Giai đoạn đầu, ưu tiên mốc resume của app để tránh embed tự kéo lùi từ lịch sử của provider.
      const isStartupPhase = now - sessionStartedAtRef.current < STARTUP_GUARD_MS;
      if (isStartupPhase) {
        const minimumExpected = Math.max(0, authoritativeStartRef.current - STARTUP_BACKWARD_TOLERANCE_SECONDS);
        if (timeFromMessage < minimumExpected) {
          return;
        }
      }

      currentTimeRef.current = timeFromMessage;
      hasDirectSignalRef.current = true;
      estimatedStartedRef.current = true; // Xác nhận video đã bắt đầu phát.
      progressSourceRef.current = "direct";
      lastDirectSignalAtRef.current = now;
      lastTickRef.current = now;
    };

    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  // Autoplay countdown for m3u8 (HLS video)
  useEffect(() => {
    if (!resolvedM3u8Url || resolvedEmbedUrl) return;
    const video = videoRef.current;
    if (!video || !currentServer) return;

    const handleVideoEnd = () => {
      if (!settings.autoplay) return;

      // Find next episode
      const currentIndex = currentServer.items.findIndex(
        (ep) => ep.name === episodeName || ep.slug === episodeSlug
      );
      const nextEp =
        currentIndex >= 0 ? currentServer.items[currentIndex + 1] : null;

      if (!nextEp || (!nextEp.link_embed && !nextEp.link_m3u8)) return;

      setNextEpisode(nextEp);
      setAutoplayCountdown(15);
    };

    video.addEventListener("ended", handleVideoEnd);
    return () => video.removeEventListener("ended", handleVideoEnd);
  }, [resolvedM3u8Url, resolvedEmbedUrl, episodeName, episodeSlug, currentServer, settings.autoplay]);

  // Autoplay countdown timer
  useEffect(() => {
    if (autoplayCountdown <= 0 || !nextEpisode || !currentServer) return;

    const timer = setTimeout(() => {
      const nextCountdown = autoplayCountdown - 1;
      setAutoplayCountdown(nextCountdown);

      if (nextCountdown === 0) {
        jumpToEpisode(nextEpisode, currentServer.name);
        setAutoplayCountdown(0);
        setNextEpisode(null);
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [autoplayCountdown, currentServer, jumpToEpisode, nextEpisode]);

  // Apply volume from settings to video element
  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = settings.volume / 100;
  }, [settings.volume]);

  // Handle HLS quality selection
  const handleQualityChange = (levelIndex: number) => {
    if (!hlsInstanceRef.current) return;
    if (levelIndex === -1) {
      // Auto quality
      hlsInstanceRef.current.currentLevel = -1;
    } else {
      hlsInstanceRef.current.currentLevel = levelIndex;
    }
    setSelectedQualityLevel(levelIndex);
  };

  const handleDownloadOffline = useCallback(async () => {
    const sourceUrl = resolvedM3u8Url || resolvedMediaUrl;
    if (!sourceUrl) {
      setOfflineMessage("Server hiện tại không hỗ trợ tải offline trực tiếp. Hãy đổi sang server có m3u8.");
      return;
    }

    if (!isTauri()) {
      setOfflineMessage("Tính năng tải offline chỉ hoạt động trong ứng dụng Tauri Desktop/Android.");
      return;
    }

    const downloadTask = beginOfflineDownload({
      movieSlug,
      movieName,
      episodeName,
      posterUrl: effectivePosterUrl,
      sourceUrl,
      kind: resolvedM3u8Url ? "hls" : "media",
    });

    // Listen for progress events
    const { listen } = await import("@tauri-apps/api/event");
    const unlisten = await listen<{ id: string; percent: number }>("download-progress", (event) => {
      if (event.payload.id === downloadTask.id) {
        updateOfflineDownload(downloadTask.id, {
          progressPercent: event.payload.percent,
          progressLabel: `Đang tải... ${event.payload.percent}%`,
        });
      }
    });

    try {
      setIsDownloadingOffline(true);
      setOfflineMessage("Đang tải phim về thiết bị (có thể mất vài phút với phim dài)...");
      updateOfflineDownload(downloadTask.id, { progressLabel: "Đang tải từ trang xem phim...", progressPercent: 0 });
      const savedPath = await invoke<string>("download_video_offline", {
        url: sourceUrl,
        fileName: `${movieSlug}_${episodeName}`,
        downloadId: downloadTask.id,
      });
      completeOfflineDownload(downloadTask.id, savedPath);
      setOfflineMessage(`Đã tải xong: ${savedPath}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Tải offline thất bại.";
      failOfflineDownload(downloadTask.id, message);
      setOfflineMessage(message);
    } finally {
      setIsDownloadingOffline(false);
      unlisten();
    }
  }, [movieSlug, movieName, episodeName, resolvedM3u8Url, resolvedMediaUrl, effectivePosterUrl]);

  // Auto-trigger download when opening from retry (one-shot to avoid duplicate task)
  useEffect(() => {
    if (!autoDownload || autoDownloadTriggeredRef.current) return;
    autoDownloadTriggeredRef.current = true;

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("autoDownload");
    setSearchParams(nextParams, { replace: true });

    // Give UI time to render first
    const timer = setTimeout(() => {
      handleDownloadOffline().catch(() => {
        setOfflineMessage("Không thể tải offline tự động.");
      });
    }, 1000);

    return () => clearTimeout(timer);
  }, [autoDownload, handleDownloadOffline, searchParams, setSearchParams]);

  const autoplayProgressPercent = Math.max(0, Math.min(100, (autoplayCountdown / 15) * 100));

  return (
    <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-8">
      <div className="cp-panel cp-reveal p-4 sm:p-5">
        <h1 className="cp-title-page mb-2">Đang xem: {decodeUnicode(episodeName)}</h1>
        <p className="cp-subtitle">Tiến trình ưu tiên theo vị trí phát thực từ player và sẽ fallback ước lượng khi player không gửi dữ liệu.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {resolvedServerName && <span className="cp-chip">Server: {resolvedServerName}</span>}
          <span className="cp-chip">Chất lượng: {currentQualityLabel}</span>
          <span className="cp-chip">Tự phát: {settings.autoplay ? "Bật" : "Tắt"}</span>
          {cloudSyncedAt && (
            <span key={cloudSyncedAt} className="rounded-full bg-green-500/20 px-2 py-0.5 text-xs text-green-400">
              ✓ Đã đồng bộ cloud
            </span>
          )}
        </div>
      </div>

      <div className="cp-reveal flex flex-wrap items-center gap-2 text-xs" style={{ animationDelay: "45ms" }}>
        <Link to={movieSlug && movieSlug !== "unknown" ? `/phim/${movieSlug}` : "/"} className="cp-btn cp-btn-ghost">
          Quay lại chi tiết phim
        </Link>
        <Link to="/" className="cp-btn cp-btn-ghost">
          Về trang chủ
        </Link>
        <button
          type="button"
          onClick={() => {
            handleDownloadOffline().catch(() => {
              setOfflineMessage("Tải offline thất bại.");
            });
          }}
          disabled={isDownloadingOffline}
          className="cp-btn cp-btn-secondary"
        >
          {isDownloadingOffline ? "Đang tải..." : "Tải về offline"}
        </button>
      </div>

      {offlineMessage && (
        <div className="cp-panel px-4 py-3 text-sm text-slate-200">
          {offlineMessage}
        </div>
      )}

      {playerError && (
        <div className="cp-error">
          {playerError}
        </div>
      )}

      {isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMediaUrl && (
        <div className="cp-panel px-4 py-5 text-sm text-slate-300">
          Đang tải nguồn phát cho tập này...
        </div>
      )}

      {!isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMediaUrl && (
        <div className="cp-error">
          Không tìm thấy nguồn phát cho tập này. Bạn có thể quay lại trang chi tiết để đổi server hoặc tập khác.
        </div>
      )}

      {availableServers.length > 0 && (
        <div className="cp-panel space-y-3 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Server</p>
            {availableServers.map((server) => {
              const active = server.name === (currentServer?.name || "");
              return (
                <button
                  key={server.name}
                  type="button"
                  onClick={() => onChangeServer(server.name)}
                  aria-label={`Chọn ${server.name}`}
                  className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                >
                  {server.name}
                </button>
              );
            })}
          </div>

          {currentServer && (
            <div className="flex flex-wrap gap-2">
              {currentServer.items.map((ep, index) => {
                const active = (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName;
                const canPlay = ep.link_embed || ep.link_m3u8;
                return canPlay ? (
                  <button
                    key={`${currentServer.name}-${ep.name}-${index}`}
                    type="button"
                    onClick={() => jumpToEpisode(ep, currentServer.name)}
                    aria-label={`Phát ${decodeUnicode(ep.name || `Tập ${index + 1}`)}`}
                    className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                  >
                    {decodeUnicode(ep.name || `Tập ${index + 1}`)}
                  </button>
                ) : (
                  <span key={`${currentServer.name}-${ep.name}-${index}`} className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-slate-200">
                    {decodeUnicode(ep.name || `Tập ${index + 1}`)}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Quality & Playback Settings */}
      {resolvedM3u8Url && hlsQualities.length > 0 && (
        <div className="cp-panel space-y-3 p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Chất lượng
              </label>
              <div className="flex flex-wrap gap-1">
                <button
                  onClick={() => handleQualityChange(-1)}
                  className={`cp-btn text-xs ${selectedQualityLevel === -1 ? "cp-btn-primary" : "cp-btn-ghost"
                    }`}
                >
                  Tự động
                </button>
                {hlsQualities.map((quality, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleQualityChange(idx)}
                    className={`cp-btn text-xs ${selectedQualityLevel === idx ? "cp-btn-primary" : "cp-btn-ghost"
                      }`}
                    title={quality.bitrate ? `${Math.ceil(quality.bitrate / 1024)} Kbps` : undefined}
                  >
                    {quality.height}p
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Âm lượng: {settings.volume}%
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={settings.volume}
                onChange={(e) => updateVolume(parseInt(e.target.value))}
                className="cp-range"
              />
            </div>
          </div>
        </div>
      )}

      {/* Autoplay Countdown */}
      {autoplayCountdown > 0 && (
        <div className="cp-panel p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <p className="text-sm font-medium text-white">
                Phát tập tiếp theo trong{" "}
                <span className="font-bold text-amber-300">{autoplayCountdown}</span>{" "}
                giây
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {nextEpisode
                  ? decodeUnicode(nextEpisode.name || "Tập tiếp theo")
                  : "Tập tiếp theo"}
              </p>
            </div>
            <button
              onClick={() => {
                setAutoplayCountdown(0);
                setNextEpisode(null);
              }}
              className="cp-btn cp-btn-ghost text-sm"
            >
              Hủy
            </button>
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-full border border-white/15 bg-white/10">
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,#f59e0b,#e50914)] transition-all duration-1000"
              style={{ width: `${autoplayProgressPercent}%` }}
            />
          </div>

          {nextEpisode && currentServer && (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  jumpToEpisode(nextEpisode, currentServer.name);
                  setAutoplayCountdown(0);
                  setNextEpisode(null);
                }}
                className="cp-btn cp-btn-secondary"
              >
                Phát ngay tập tiếp theo
              </button>
            </div>
          )}
        </div>
      )}

      {resolvedEmbedUrl ? (
        <div className="cp-media-frame overflow-hidden rounded-2xl p-2">
          <iframe
            src={buildEmbedSrc(resolvedEmbedUrl, initialResumeSeconds || resumeAt)}
            className="aspect-video w-full rounded-xl"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            loading="eager"
            referrerPolicy="no-referrer"
            title={`Trình phát ${decodeUnicode(episodeName)}`}
          />
        </div>
      ) : resolvedM3u8Url || resolvedMediaUrl ? (
        <div className="cp-media-frame overflow-hidden rounded-2xl p-2">
          <video
            ref={videoRef}
            className="aspect-video w-full rounded-xl"
            controls
            autoPlay
            playsInline
            title={`Trình phát ${decodeUnicode(episodeName)}`}
          />
        </div>
      ) : (
        <div className="cp-panel p-5 text-sm text-slate-300">
          Khu vực phát sẽ hiển thị tại đây khi có nguồn phát hợp lệ.
        </div>
      )}
    </section>
  );
}
