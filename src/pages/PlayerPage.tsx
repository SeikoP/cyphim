import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSettings } from "../contexts/SettingsContext";
import { useRuntimeStatus } from "../runtime/status/runtime-status";
import { markEpisodeAsSeen } from "../runtime/content/episode-tracker";
import { buildPlaybackRecoveryKey, clearPlaybackRecoveryRecord, registerPlaybackFailure } from "../runtime/recovery/playback-recovery";
import { decodeUnicode, getMovieDetail } from "../services/api";
import { upsertContinueWatching } from "../services/library";
import type { EpisodeItem } from "../types/movie";

type PlayerKind = "none" | "embed" | "hls" | "media" | "mpegts";

interface QualityOption {
  height: number;
  bitrate: number;
}

type HlsErrorDataLike = {
  type?: unknown;
  details?: string;
  fatal?: boolean;
  response?: { code?: unknown; text?: unknown };
  error?: unknown;
  reason?: unknown;
};

function getHlsErrorText(data: HlsErrorDataLike): string {
  const rawError = (data as { error?: unknown }).error;
  if (typeof rawError === "string" && rawError.trim()) return rawError.trim();
  const reason = (data as { reason?: unknown }).reason;
  if (typeof reason === "string" && reason.trim()) return reason.trim();
  const response = data.response as { code?: unknown; text?: unknown } | undefined;
  if (response && typeof response.code === "number") return `HTTP ${response.code}`;
  if (response && typeof response.text === "string" && response.text.trim()) return response.text.trim();
  return data.details || "Lỗi phát HLS";
}

export function PlayerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, updateVolume } = useSettings();
  const runtimeStatus = useRuntimeStatus();
  const isAndroidCompact = runtimeStatus?.config.uiProfile === "android-compact";

  const embedUrl = searchParams.get("embedUrl") || "";
  const m3u8Url = searchParams.get("m3u8Url") || "";
  const mpegtsUrl = searchParams.get("mpegtsUrl") || "";
  const mediaUrl = searchParams.get("mediaUrl") || "";
  const resumeAt = Number(searchParams.get("resumeAt") || "0");
  const movieSlug = searchParams.get("movieSlug") || "unknown";
  const movieName = searchParams.get("movieName") || movieSlug;
  const posterUrl = searchParams.get("posterUrl") || "";
  const episodeName = searchParams.get("episodeName") || "tap-1";
  const episodeSlug = searchParams.get("episodeSlug") || "";
  const serverName = searchParams.get("serverName") || "";

  const [playerError, setPlayerError] = useState<string | null>(null);
  const [resolvedEmbedUrl, setResolvedEmbedUrl] = useState(embedUrl);
  const [resolvedM3u8Url, setResolvedM3u8Url] = useState(m3u8Url);
  const [resolvedMpegtsUrl, setResolvedMpegtsUrl] = useState(mpegtsUrl);
  const [resolvedMediaUrl, setResolvedMediaUrl] = useState(mediaUrl);
  const [isResolvingSource, setIsResolvingSource] = useState(false);
  const [availableServers, setAvailableServers] = useState<Array<{ name: string; items: EpisodeItem[] }>>([]);
  const [resolvedServerName, setResolvedServerName] = useState(serverName);
  const [autoplayCountdown, setAutoplayCountdown] = useState(0);
  const [nextEpisode, setNextEpisode] = useState<EpisodeItem | null>(null);
  const [playerKind, setPlayerKind] = useState<PlayerKind>("none");
  const [qualityOptions, setQualityOptions] = useState<QualityOption[]>([]);
  const [selectedQualityLevel, setSelectedQualityLevel] = useState(-1);
  const [serverPanelOpen, setServerPanelOpen] = useState(!isAndroidCompact);
  const [episodePanelOpen, setEpisodePanelOpen] = useState(!isAndroidCompact);
  const recoveryKey = useMemo(
    () => buildPlaybackRecoveryKey(movieSlug, episodeName, resolvedServerName || serverName),
    [episodeName, movieSlug, resolvedServerName, serverName]
  );

  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<{
    destroy: () => void;
    startLoad: () => void;
    recoverMediaError: () => void;
    currentLevel: number;
    levels: Array<{ height: number; bitrate: number }>;
  } | null>(null);
  const mpegtsRef = useRef<{
    destroy: () => void;
    attachMediaElement: (element: HTMLMediaElement) => void;
    load: () => void;
    play: () => Promise<void> | void;
  } | null>(null);
  const switchedServerKeysRef = useRef<Set<string>>(new Set());
  const lastSavedTimeRef = useRef(0);
  const lastPersistedResumeRef = useRef(0);
  const hlsRecoveryAttemptsRef = useRef({ network: 0, media: 0 });
  const pendingResumeAtRef = useRef(0);
  const latestProgressRef = useRef({ currentTime: 0, duration: 0, resumeTime: 0 });

  const applyResumePosition = useCallback((video: HTMLVideoElement | null) => {
    if (!video) return;
    const targetTime = pendingResumeAtRef.current;
    if (!(targetTime > 0)) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;

    const safeTarget = Math.min(targetTime, Math.max(0, video.duration - 2));
    if (!(safeTarget > 0)) {
      pendingResumeAtRef.current = 0;
      return;
    }

    try {
      video.currentTime = safeTarget;
      pendingResumeAtRef.current = 0;
    } catch {
      // Sẽ thử lại ở loadedmetadata/canplay kế tiếp.
    }
  }, []);

  useEffect(() => {
    setResolvedEmbedUrl(embedUrl);
    setResolvedM3u8Url(m3u8Url);
    setResolvedMpegtsUrl(mpegtsUrl);
    setResolvedMediaUrl(mediaUrl);
    setResolvedServerName(serverName);
    setPlayerError(null);
    setQualityOptions([]);
    setSelectedQualityLevel(-1);
    hlsRecoveryAttemptsRef.current = { network: 0, media: 0 };
    pendingResumeAtRef.current = resumeAt > 0 ? resumeAt : 0;
    lastPersistedResumeRef.current = resumeAt > 0 ? resumeAt : 0;
    latestProgressRef.current = {
      currentTime: resumeAt > 0 ? resumeAt : 0,
      duration: 0,
      resumeTime: resumeAt > 0 ? resumeAt : 0,
    };
    if (isAndroidCompact) {
      setServerPanelOpen(false);
      setEpisodePanelOpen(false);
    }
  }, [embedUrl, isAndroidCompact, m3u8Url, mpegtsUrl, mediaUrl, resumeAt, serverName]);

  useEffect(() => {
    let cancelled = false;

    async function resolveLatestEpisodeSource() {
      if (embedUrl || m3u8Url || mpegtsUrl || mediaUrl) return;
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
              items,
            };
          })
          .filter((server) => server.items.length > 0);

        const preferredServer = normalizedServers.find((server) => server.name === decodeUnicode(serverName || ""));
        const searchOrder = preferredServer
          ? [preferredServer, ...normalizedServers.filter((server) => server !== preferredServer)]
          : normalizedServers;

        let selectedServer: { name: string; items: EpisodeItem[] } | undefined;
        let selectedEpisode: EpisodeItem | undefined;

        for (const server of searchOrder) {
          const bySlug = episodeSlug
            ? server.items.find((ep) => ep.slug === episodeSlug && (ep.link_embed || ep.link_m3u8))
            : undefined;
          const byName = server.items.find((ep) => ep.name === episodeName && (ep.link_embed || ep.link_m3u8));
          const found = bySlug || byName;
          if (found) {
            selectedServer = server;
            selectedEpisode = found;
            break;
          }
        }

        if (!selectedServer || !selectedEpisode) {
          for (const server of searchOrder) {
            const firstPlayable = server.items.find((ep) => ep.link_embed || ep.link_m3u8);
            if (firstPlayable) {
              selectedServer = server;
              selectedEpisode = firstPlayable;
              break;
            }
          }
        }

        if (cancelled) return;
        setAvailableServers(normalizedServers);

        if (selectedEpisode?.link_m3u8) {
          setResolvedEmbedUrl(selectedEpisode.link_embed || "");
          setResolvedM3u8Url(selectedEpisode.link_m3u8);
          setResolvedMediaUrl("");
          setResolvedServerName(selectedServer?.name || "");
        } else if (selectedEpisode?.link_embed) {
          setResolvedEmbedUrl(selectedEpisode.link_embed);
          setResolvedM3u8Url("");
          setResolvedMediaUrl("");
          setResolvedServerName(selectedServer?.name || "");
        }
      } catch {
        // keep current route state on resolve failure
      } finally {
        if (!cancelled) setIsResolvingSource(false);
      }
    }

    void resolveLatestEpisodeSource();
    return () => {
      cancelled = true;
    };
  }, [embedUrl, episodeName, episodeSlug, m3u8Url, mpegtsUrl, mediaUrl, movieSlug, serverName]);

  const jumpToEpisode = useCallback((targetEpisode: EpisodeItem, targetServerName: string) => {
    if (!targetEpisode.link_embed && !targetEpisode.link_m3u8) return;

    const next = new URLSearchParams(searchParams);
    next.set("m3u8Url", targetEpisode.link_m3u8 || "");
    next.set("embedUrl", targetEpisode.link_embed || "");
    next.delete("mpegtsUrl");
    next.delete("mediaUrl");
    next.set("episodeName", targetEpisode.name);
    next.set("episodeSlug", targetEpisode.slug || "");
    next.set("serverName", targetServerName);
    next.set("resumeAt", "0");
    setSearchParams(next);
  }, [searchParams, setSearchParams]);

  const findAlternativeHlsEpisode = useCallback((): { episode: EpisodeItem; serverName: string } | null => {
    if (!availableServers.length) return null;

    for (const server of availableServers) {
      if (server.name === resolvedServerName) continue;
      const matchedEpisode = server.items.find((ep) => {
        if (!ep.link_m3u8) return false;
        if (episodeSlug && ep.slug) return ep.slug === episodeSlug;
        return ep.name === episodeName;
      });
      if (matchedEpisode) {
        return { episode: matchedEpisode, serverName: server.name };
      }
    }

    return null;
  }, [availableServers, episodeName, episodeSlug, resolvedServerName]);

  const switchToAlternativeHls = useCallback((reason: string): boolean => {
    const currentKey = `${movieSlug}::${episodeSlug || episodeName}::${resolvedServerName || "unknown"}`;
    if (switchedServerKeysRef.current.has(currentKey)) return false;

    const alternative = findAlternativeHlsEpisode();
    if (!alternative) {
      setPlayerError(reason);
      return false;
    }

    switchedServerKeysRef.current.add(currentKey);
    setPlayerError(`${reason} Đang chuyển sang server M3U8 khác.`);
    jumpToEpisode(alternative.episode, alternative.serverName);
    return true;
  }, [episodeName, episodeSlug, findAlternativeHlsEpisode, jumpToEpisode, movieSlug, resolvedServerName]);

  const switchToEmbedFallback = useCallback((reason: string): boolean => {
    if (!resolvedEmbedUrl) return false;
    setPlayerError(`${reason} Chuyển sang nguồn embed.`);
    setResolvedM3u8Url("");
    setResolvedMpegtsUrl("");
    setResolvedMediaUrl("");
    setPlayerKind("embed");
    return true;
  }, [resolvedEmbedUrl]);

  const handlePlaybackFailure = useCallback((reason: string) => {
    const recovery = registerPlaybackFailure(recoveryKey, reason);
    if (recovery.shouldRecover) {
      setPlayerError(`${reason} Đã tự động xóa cache phát video sau ${recovery.count} lỗi lặp lại. Hãy mở lại tập để lấy nguồn mới từ API.`);
      return;
    }
    setPlayerError(`Lỗi phát video: ${reason}`);
  }, [recoveryKey]);

  useEffect(() => {
    const video = videoRef.current;
    let cancelled = false;

    mpegtsRef.current?.destroy();
    mpegtsRef.current = null;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    setQualityOptions([]);
    setSelectedQualityLevel(-1);
    setPlayerError(null);

    if (isAndroidCompact && resolvedMediaUrl) {
      setPlayerKind("media");
      if (!video) return;
      video.src = resolvedMediaUrl;
      clearPlaybackRecoveryRecord(recoveryKey);
      video.addEventListener("loadedmetadata", () => applyResumePosition(video), { once: true });
      video.addEventListener("canplay", () => applyResumePosition(video), { once: true });
      void video.play().catch(() => {});
      return;
    }

    if (resolvedM3u8Url) {
      setPlayerKind("hls");
      if (!video) return;

      const attachHls = async () => {
        const HlsModule = await import("hls.js");
        const HlsCtor = HlsModule.default;
        if (cancelled) return;

        if (HlsCtor.isSupported()) {
          let hlsStarted = false;
          const hls = new HlsCtor({
            startPosition: resumeAt > 0 ? resumeAt : -1,
          });
          hlsRef.current = hls;
          hls.loadSource(resolvedM3u8Url);
          hls.attachMedia(video);

          const startupTimer = window.setTimeout(() => {
            if (hlsStarted || cancelled) return;
            if (switchToAlternativeHls("Nguồn HLS không phản hồi.")) {
              return;
            }
            if (switchToEmbedFallback("Nguồn HLS không phản hồi.")) {
              return;
            }
            setPlayerError("Nguồn HLS không phản hồi.");
          }, 12000);

          hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
            if (cancelled) return;
            hlsStarted = true;
            window.clearTimeout(startupTimer);
            clearPlaybackRecoveryRecord(recoveryKey);
            const nextOptions = hls.levels
              .map((level) => ({ height: level.height, bitrate: level.bitrate }))
              .filter((option) => option.height > 0);
            setQualityOptions(nextOptions);
            setSelectedQualityLevel(-1);
            applyResumePosition(video);
            void video.play().catch(() => {});
          });
          hls.on(HlsCtor.Events.ERROR, (_event: string, data: HlsErrorDataLike) => {
            if (cancelled) return;
            const detailText = getHlsErrorText(data);
            const errorType = String(data.type || "");

            if (data.details === "fragParsingError") {
              if (switchToAlternativeHls(`Nguồn M3U8 hiện tại không tương thích: ${detailText}`)) {
                return;
              }
              if (switchToEmbedFallback(`Nguồn M3U8 hiện tại không tương thích: ${detailText}`)) {
                return;
              }
              handlePlaybackFailure(detailText);
              return;
            }

            if (!data.fatal) return;
            window.clearTimeout(startupTimer);

            if (errorType === HlsCtor.ErrorTypes.NETWORK_ERROR) {
              if (hlsRecoveryAttemptsRef.current.network < 2) {
                hlsRecoveryAttemptsRef.current.network += 1;
                setPlayerError(`Nguồn M3U8 bị gián đoạn mạng. Đang thử lại lần ${hlsRecoveryAttemptsRef.current.network}...`);
                hls.startLoad();
                return;
              }
              if (switchToAlternativeHls(`Nguồn M3U8 lỗi mạng: ${detailText}`)) {
                return;
              }
            }

            if (errorType === HlsCtor.ErrorTypes.MEDIA_ERROR) {
              if (hlsRecoveryAttemptsRef.current.media < 1) {
                hlsRecoveryAttemptsRef.current.media += 1;
                setPlayerError("Nguồn M3U8 gặp lỗi giải mã. Đang thử khôi phục player...");
                hls.recoverMediaError();
                return;
              }
              if (switchToAlternativeHls(`Nguồn M3U8 lỗi giải mã: ${detailText}`)) {
                return;
              }
            }

            if (switchToAlternativeHls(`Nguồn M3U8 gặp lỗi: ${detailText}`)) {
              return;
            }
            if (switchToEmbedFallback(`Nguồn M3U8 gặp lỗi: ${detailText}`)) {
              return;
            }
            handlePlaybackFailure(detailText);
          });

          video.addEventListener("loadedmetadata", () => {
            if (cancelled) return;
            hlsStarted = true;
            window.clearTimeout(startupTimer);
            hlsRecoveryAttemptsRef.current = { network: 0, media: 0 };
            clearPlaybackRecoveryRecord(recoveryKey);
            applyResumePosition(video);
          }, { once: true });

          video.addEventListener("canplay", () => {
            if (cancelled) return;
            applyResumePosition(video);
          }, { once: true });

          return;
        }

        if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = resolvedM3u8Url;
          clearPlaybackRecoveryRecord(recoveryKey);
          video.addEventListener("loadedmetadata", () => applyResumePosition(video), { once: true });
          video.addEventListener("canplay", () => applyResumePosition(video), { once: true });
          void video.play().catch(() => {});
          return;
        }

        setPlayerError("Thiết bị không hỗ trợ phát HLS.");
      };

      void attachHls();
      return () => {
        cancelled = true;
        hlsRef.current?.destroy();
        hlsRef.current = null;
      };
    }

    if (resolvedMediaUrl) {
      setPlayerKind("media");
      if (!video) return;
      video.src = resolvedMediaUrl;
      clearPlaybackRecoveryRecord(recoveryKey);
      video.addEventListener("loadedmetadata", () => applyResumePosition(video), { once: true });
      video.addEventListener("canplay", () => applyResumePosition(video), { once: true });
      void video.play().catch(() => {});
      return;
    }

    if (resolvedMpegtsUrl) {
      setPlayerKind("mpegts");
      if (!video) return;

      const attachMpegTs = async () => {
        const mpegtsModule = await import("mpegts.js");
        if (cancelled) return;
        const mpegts = mpegtsModule.default;
        if (!mpegts.getFeatureList().msePlayback) {
          setPlayerError("Thiết bị không hỗ trợ phát MPEG-TS offline.");
          return;
        }

        const player = mpegts.createPlayer({
          type: "mpegts",
          isLive: false,
          url: resolvedMpegtsUrl,
        });
        mpegtsRef.current = player;
        player.attachMediaElement(video);
        player.load();
        clearPlaybackRecoveryRecord(recoveryKey);
        video.addEventListener("loadedmetadata", () => applyResumePosition(video), { once: true });
        video.addEventListener("canplay", () => applyResumePosition(video), { once: true });
        const playAttempt = player.play();
        if (playAttempt && typeof (playAttempt as Promise<void>).catch === "function") {
          void (playAttempt as Promise<void>).catch(() => {});
        }
      };

      void attachMpegTs();
      return () => {
        cancelled = true;
        mpegtsRef.current?.destroy();
        mpegtsRef.current = null;
      };
    }

    if (resolvedEmbedUrl) {
      setPlayerKind("embed");
      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
      return;
    }

    setPlayerKind("none");
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    return () => {
      cancelled = true;
    };
  }, [applyResumePosition, handlePlaybackFailure, isAndroidCompact, recoveryKey, resumeAt, resolvedEmbedUrl, resolvedM3u8Url, resolvedMpegtsUrl, resolvedMediaUrl, switchToAlternativeHls, switchToEmbedFallback]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = settings.volume / 100;
  }, [settings.volume, playerKind, episodeName, episodeSlug]);

  const currentServer = useMemo(() => {
    if (!availableServers.length) return undefined;
    return availableServers.find((server) => server.name === resolvedServerName) || availableServers[0];
  }, [availableServers, resolvedServerName]);

  const currentQualityLabel = useMemo(() => {
    const quality = selectedQualityLevel >= 0 ? qualityOptions[selectedQualityLevel] : undefined;
    if (quality?.height) return `${quality.height}p`;
    return settings.quality || "auto";
  }, [qualityOptions, selectedQualityLevel, settings.quality]);

  const currentSourceLabel = useMemo(() => {
    if (playerKind === "hls") return "M3U8";
    if (playerKind === "mpegts") return "MPEG-TS";
    if (playerKind === "embed") return "Embed";
    if (playerKind === "media") return "Media";
    return "Chưa có";
  }, [playerKind]);


  const persistPlaybackProgress = useCallback((options?: { forceKeep?: boolean }) => {
    const video = videoRef.current;
    if (playerKind === "embed" || playerKind === "none") return;
    if (!movieSlug || movieSlug === "unknown" || !episodeName) return;

    const currentTime = Math.max(
        latestProgressRef.current.currentTime,
        video && Number.isFinite(video.currentTime) ? video.currentTime : 0
    );
    const duration = Math.max(
      latestProgressRef.current.duration,
      video && Number.isFinite(video.duration) ? video.duration : 0
    );
    const resumeTime = Math.max(latestProgressRef.current.resumeTime, lastPersistedResumeRef.current);

    upsertContinueWatching(
      {
        movieSlug,
        movieName: decodeUnicode(movieName || movieSlug),
        posterUrl,
        episodeName,
        episodeSlug,
        embedUrl: resolvedEmbedUrl || "",
        m3u8Url: resolvedM3u8Url || "",
        currentTime,
        resumeTime,
        duration,
        progressSource: "direct",
        subtitleLangUsed: settings.subtitle_lang,
        qualityWatched: currentQualityLabel,
        updatedAt: Date.now(),
      },
      options
    );
  }, [
    currentQualityLabel,
    episodeName,
    episodeSlug,
    movieName,
    movieSlug,
    playerKind,
    posterUrl,
    resolvedEmbedUrl,
    resolvedM3u8Url,
    settings.subtitle_lang,
  ]);

  const onChangeServer = (targetName: string) => {
    const targetServer = availableServers.find((server) => server.name === targetName);
    if (!targetServer) return;
    const playable = targetServer.items.find((ep) => ep.link_embed || ep.link_m3u8);
    if (!playable) return;
    jumpToEpisode(playable, targetName);
  };

  useEffect(() => {
    if (playerKind === "embed" || playerKind === "none") return;
    const video = videoRef.current;
    if (!video || !currentServer) return;

    const handleVideoEnd = () => {
      if (!settings.autoplay) return;
      const currentIndex = currentServer.items.findIndex((ep) => ep.name === episodeName || ep.slug === episodeSlug);
      const nextEp = currentIndex >= 0 ? currentServer.items[currentIndex + 1] : null;
      if (!nextEp || (!nextEp.link_embed && !nextEp.link_m3u8)) return;
      setNextEpisode(nextEp);
      setAutoplayCountdown(15);
    };

    video.addEventListener("ended", handleVideoEnd);
    return () => video.removeEventListener("ended", handleVideoEnd);
  }, [currentServer, episodeName, episodeSlug, playerKind, settings.autoplay]);

  useEffect(() => {
    if (autoplayCountdown <= 0 || !nextEpisode || !currentServer) return;
    const timer = window.setTimeout(() => {
      const nextCountdown = autoplayCountdown - 1;
      setAutoplayCountdown(nextCountdown);
      if (nextCountdown === 0) {
        jumpToEpisode(nextEpisode, currentServer.name);
        setAutoplayCountdown(0);
        setNextEpisode(null);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoplayCountdown, currentServer, jumpToEpisode, nextEpisode]);

  const handleQualityChange = (levelIndex: number) => {
    if (!hlsRef.current) return;
    hlsRef.current.currentLevel = levelIndex;
    setSelectedQualityLevel(levelIndex);
  };

  const autoplayProgressPercent = Math.max(0, Math.min(100, (autoplayCountdown / 15) * 100));

  useEffect(() => {
    if (!movieSlug || movieSlug === "unknown") return;
    if (!episodeName) return;
    markEpisodeAsSeen(movieSlug, episodeName);
  }, [episodeName, movieSlug]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || playerKind === "embed" || playerKind === "none") return;

    const saveIfNeeded = (force = false) => {
      const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const nextResumeTime = force
        ? Math.max(lastPersistedResumeRef.current, currentTime)
        : currentTime >= lastPersistedResumeRef.current + 8
          ? currentTime
          : lastPersistedResumeRef.current;
      latestProgressRef.current = { currentTime, duration, resumeTime: nextResumeTime };
      if (!force && currentTime - lastSavedTimeRef.current < 10) return;
      lastSavedTimeRef.current = currentTime;
      if (nextResumeTime > lastPersistedResumeRef.current) {
        lastPersistedResumeRef.current = nextResumeTime;
      }
      persistPlaybackProgress({ forceKeep: force });
    };

    const handleTimeUpdate = () => saveIfNeeded(false);
    const handlePause = () => saveIfNeeded(true);
    const handleSeeked = () => saveIfNeeded(true);
    const handleEnded = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      latestProgressRef.current = { currentTime: duration, duration, resumeTime: duration };
      lastSavedTimeRef.current = duration;
      lastPersistedResumeRef.current = duration;
      persistPlaybackProgress();
    };
    const handlePageHide = () => saveIfNeeded(true);

    video.addEventListener("timeupdate", handleTimeUpdate);
    video.addEventListener("pause", handlePause);
    video.addEventListener("seeked", handleSeeked);
    video.addEventListener("ended", handleEnded);
    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handlePageHide);

    return () => {
      saveIfNeeded(true);
      video.removeEventListener("timeupdate", handleTimeUpdate);
      video.removeEventListener("pause", handlePause);
      video.removeEventListener("seeked", handleSeeked);
      video.removeEventListener("ended", handleEnded);
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handlePageHide);
    };
  }, [persistPlaybackProgress, playerKind]);

  return (
    <section className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-8">
      <div className="cp-detail-section cp-reveal p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="cp-eyebrow">Player</p>
            <h1 className="cp-title-page mt-2">Đang xem: {decodeUnicode(episodeName)}</h1>
            <p className="cp-subtitle mt-2">Phát trực tiếp từ link API, ưu tiên M3U8 hoặc media trực tiếp trước khi fallback.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {resolvedServerName && <span className="cp-chip">Server: {resolvedServerName}</span>}
            <span className="cp-chip">Nguồn phát: {currentSourceLabel}</span>
            {!isAndroidCompact && <span className="cp-chip">Chất lượng: {currentQualityLabel}</span>}
            {!isAndroidCompact && <span className="cp-chip">Tự phát: {settings.autoplay ? "Bật" : "Tắt"}</span>}
          </div>
        </div>
      </div>

      <div className="cp-reveal flex flex-wrap items-center gap-2 text-xs" style={{ animationDelay: "45ms" }}>
        <Link to={movieSlug && movieSlug !== "unknown" ? `/phim/${movieSlug}` : "/"} className="cp-btn cp-btn-ghost">
          Quay lại chi tiết phim
        </Link>
        <Link to="/" className="cp-btn cp-btn-ghost">
          Về trang chủ
        </Link>
      </div>

      {playerError && <div className="cp-error">{playerError}</div>}

      {isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMpegtsUrl && !resolvedMediaUrl && (
        <div className="cp-control-slab text-sm text-slate-300">
          Đang tải nguồn phát cho tập này...
        </div>
      )}

      {!isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMpegtsUrl && !resolvedMediaUrl && (
        <div className="cp-error">
          Không tìm thấy nguồn phát cho tập này. Bạn có thể quay lại trang chi tiết để đổi server hoặc tập khác.
        </div>
      )}

      <div className="cp-player-layout">
        <div className="space-y-4">
          {autoplayCountdown > 0 && (
            <div className="cp-detail-section p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1">
                  <p className="text-sm font-medium text-white">
                    Phát tập tiếp theo trong <span className="font-bold text-amber-300">{autoplayCountdown}</span> giây
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {nextEpisode ? decodeUnicode(nextEpisode.name || "Tập tiếp theo") : "Tập tiếp theo"}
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

          {(resolvedM3u8Url || resolvedMpegtsUrl || resolvedMediaUrl) ? (
            <div className="cp-player-stage p-2">
              <video
                ref={videoRef}
                className="aspect-video w-full rounded-[1.2rem]"
                controls
                autoPlay
                playsInline
                title={`Trình phát ${decodeUnicode(episodeName)}`}
              />
            </div>
          ) : resolvedEmbedUrl ? (
            <div className="cp-player-stage p-2">
              <iframe
                src={resolvedEmbedUrl}
                className="aspect-video w-full rounded-[1.2rem]"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                loading="eager"
                referrerPolicy="no-referrer"
                title={`Trình phát ${decodeUnicode(episodeName)}`}
              />
            </div>
          ) : (
            <div className="cp-detail-section p-5 text-sm text-slate-300">
              Khu vực phát sẽ hiển thị tại đây khi có nguồn phát hợp lệ.
            </div>
          )}
        </div>

        <aside className="cp-player-sidebar p-4">
          <div className="cp-soft-list">
            {playerKind === "hls" && qualityOptions.length > 1 && (
              <div className="cp-control-slab space-y-3">
                <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chất lượng</label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => handleQualityChange(-1)}
                    className={`cp-btn text-xs ${selectedQualityLevel === -1 ? "cp-btn-primary" : "cp-btn-ghost"}`}
                  >
                    Tự động
                  </button>
                  {qualityOptions.map((quality, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleQualityChange(idx)}
                      className={`cp-btn text-xs ${selectedQualityLevel === idx ? "cp-btn-primary" : "cp-btn-ghost"}`}
                      title={quality.bitrate ? `${Math.ceil(quality.bitrate / 1024)} Kbps` : undefined}
                    >
                      {quality.height}p
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="cp-control-slab space-y-3">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                Âm lượng: {settings.volume}%
              </label>
              <input
                type="range"
                min="0"
                max="100"
                value={settings.volume}
                onChange={(e) => updateVolume(parseInt(e.target.value, 10))}
                className="cp-range"
              />
            </div>

            {availableServers.length > 0 && (
              <div className="cp-control-slab space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Server</p>
                  {isAndroidCompact && (
                    <button type="button" onClick={() => setServerPanelOpen((prev) => !prev)} className="cp-btn cp-btn-ghost text-xs">
                      {serverPanelOpen ? "Ẩn" : "Mở"}
                    </button>
                  )}
                </div>
                {(!isAndroidCompact || serverPanelOpen) && (
                <div className="flex flex-wrap gap-2">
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
                )}
              </div>
            )}

            {currentServer && (
              <div className="cp-control-slab space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Danh sách tập</p>
                  {isAndroidCompact && (
                    <button type="button" onClick={() => setEpisodePanelOpen((prev) => !prev)} className="cp-btn cp-btn-ghost text-xs">
                      {episodePanelOpen ? "Ẩn" : "Mở"}
                    </button>
                  )}
                </div>
                {(!isAndroidCompact || episodePanelOpen) && (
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
          </div>
        </aside>
      </div>
    </section>
  );
}
