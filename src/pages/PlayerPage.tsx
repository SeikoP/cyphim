import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSettings } from "../contexts/SettingsContext";
import { mediaRuntime, type RuntimePlaybackController, type RuntimePlayerSnapshot } from "../runtime";
import { decodeUnicode, getMovieDetail } from "../services/api";
import type { EpisodeItem } from "../types/movie";

function getDeviceName(): string {
  try {
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) return "Android";
    if (/Windows/i.test(ua)) return "Windows";
    if (/Macintosh|Mac OS X/i.test(ua)) return "macOS";
    if (/Linux/i.test(ua)) return "Linux";
    return "Unknown";
  } catch {
    return "Unknown";
  }
}

const EMPTY_SNAPSHOT: RuntimePlayerSnapshot = {
  session: null,
  embedUrl: "",
  error: null,
  offlineMessage: null,
  isDownloadingOffline: false,
  cloudSyncedAt: null,
  qualityOptions: [],
  selectedQualityLevel: -1,
};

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
  const [isResolvingSource, setIsResolvingSource] = useState(false);
  const [availableServers, setAvailableServers] = useState<Array<{ name: string; items: EpisodeItem[] }>>([]);
  const [resolvedServerName, setResolvedServerName] = useState(serverName);
  const [autoplayCountdown, setAutoplayCountdown] = useState(0);
  const [nextEpisode, setNextEpisode] = useState<EpisodeItem | null>(null);
  const [snapshot, setSnapshot] = useState<RuntimePlayerSnapshot>(EMPTY_SNAPSHOT);

  const videoRef = useRef<HTMLVideoElement>(null);
  const controllerRef = useRef<RuntimePlaybackController | null>(null);
  const autoDownloadTriggeredRef = useRef(false);
  const deviceName = useMemo(() => getDeviceName(), []);
  const mediaId = useMemo(() => `${movieSlug}__${episodeSlug || episodeName}`, [episodeName, episodeSlug, movieSlug]);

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

        if (selectedEpisode?.link_embed) {
          setResolvedEmbedUrl(selectedEpisode.link_embed);
          setResolvedM3u8Url(selectedEpisode.link_m3u8 || "");
          setResolvedMediaUrl("");
          setResolvedServerName(selectedServer?.name || "");
        } else if (selectedEpisode?.link_m3u8) {
          setResolvedEmbedUrl("");
          setResolvedM3u8Url(selectedEpisode.link_m3u8);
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
  }, [embedUrl, episodeName, episodeSlug, m3u8Url, mediaUrl, movieSlug, serverName]);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe = () => {};
    const existing = controllerRef.current;
    controllerRef.current = null;
    if (existing) {
      void existing.dispose();
    }

    if (!resolvedEmbedUrl && !resolvedM3u8Url && !resolvedMediaUrl) {
      setSnapshot(EMPTY_SNAPSHOT);
      return;
    }

    const controller = mediaRuntime.createPlaybackController(
      {
        mediaId,
        movieSlug,
        movieName,
        episodeName,
        episodeSlug,
        posterUrl,
        sources: {
          embedUrl: resolvedEmbedUrl,
          hlsUrl: resolvedM3u8Url,
          mediaUrl: resolvedMediaUrl,
        },
        resumeAt,
      },
      {
        subtitleLangUsed: settings.subtitle_lang,
        defaultQualityLabel: settings.quality,
        deviceName,
      }
    );

    controllerRef.current = controller;
    unsubscribe = controller.subscribe((next) => {
      if (cancelled) return;
      setSnapshot(next);
      setPlayerError(next.error);
    });

    void controller.open().catch((error) => {
      if (!cancelled) {
        setPlayerError(error instanceof Error ? error.message : "Không thể mở phiên playback.");
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      void controller.dispose();
    };
  }, [deviceName, episodeName, episodeSlug, mediaId, movieName, movieSlug, posterUrl, resolvedEmbedUrl, resolvedM3u8Url, resolvedMediaUrl, resumeAt, settings.quality, settings.subtitle_lang]);

  useEffect(() => {
    controllerRef.current?.updateContext({
      subtitleLangUsed: settings.subtitle_lang,
      defaultQualityLabel: settings.quality,
      deviceName,
    });
  }, [deviceName, settings.quality, settings.subtitle_lang]);

  useEffect(() => {
    controllerRef.current?.attachVideoElement(videoRef.current);
    return () => {
      controllerRef.current?.attachVideoElement(null);
    };
  }, [snapshot.session?.sessionId]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      controllerRef.current?.handleEmbedMessage(event.data);
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = settings.volume / 100;
  }, [settings.volume, snapshot.session?.sessionId]);

  const currentServer = useMemo(() => {
    if (!availableServers.length) return undefined;
    return availableServers.find((server) => server.name === resolvedServerName) || availableServers[0];
  }, [availableServers, resolvedServerName]);

  const currentQualityLabel = useMemo(() => {
    const selected = snapshot.selectedQualityLevel;
    const quality = selected >= 0 ? snapshot.qualityOptions[selected] : undefined;
    if (quality?.height) {
      return `${quality.height}p`;
    }
    return settings.quality || "auto";
  }, [settings.quality, snapshot.qualityOptions, snapshot.selectedQualityLevel]);

  const jumpToEpisode = useCallback((targetEpisode: EpisodeItem, targetServerName: string) => {
    if (!targetEpisode.link_embed && !targetEpisode.link_m3u8) return;

    const nextResume = mediaRuntime.getResume({
      mediaId: `${movieSlug}__${targetEpisode.slug || targetEpisode.name}`,
      movieSlug,
      episodeName: targetEpisode.name,
      resumeAt: 0,
    }).position;

    const next = new URLSearchParams(searchParams);
    next.set("embedUrl", targetEpisode.link_embed || "");
    next.set("m3u8Url", targetEpisode.link_m3u8 || "");
    next.delete("mediaUrl");
    next.set("episodeName", targetEpisode.name);
    next.set("episodeSlug", targetEpisode.slug || "");
    next.set("serverName", targetServerName);
    next.set("resumeAt", String(nextResume));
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
    if (!snapshot.session || snapshot.session.streamKind === "embed") return;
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
  }, [currentServer, episodeName, episodeSlug, settings.autoplay, snapshot.session]);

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
    controllerRef.current?.setQualityLevel(levelIndex);
  };

  const handleDownloadOffline = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) {
      setPlayerError("Phiên playback chưa sẵn sàng.");
      return;
    }

    try {
      await controller.downloadOffline();
    } catch (error) {
      setPlayerError(error instanceof Error ? error.message : "Tải offline thất bại.");
    }
  }, []);

  useEffect(() => {
    if (!autoDownload || autoDownloadTriggeredRef.current) return;
    autoDownloadTriggeredRef.current = true;

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("autoDownload");
    setSearchParams(nextParams, { replace: true });

    const timer = window.setTimeout(() => {
      void handleDownloadOffline();
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [autoDownload, handleDownloadOffline, searchParams, setSearchParams]);

  const autoplayProgressPercent = Math.max(0, Math.min(100, (autoplayCountdown / 15) * 100));

  return (
    <section className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-8">
      <div className="cp-panel cp-reveal p-4 sm:p-5">
        <h1 className="cp-title-page mb-2">Đang xem: {decodeUnicode(episodeName)}</h1>
        <p className="cp-subtitle">Player chỉ đọc RuntimeStream. Toàn bộ resume, buffering và download đã đi qua media runtime.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {resolvedServerName && <span className="cp-chip">Server: {resolvedServerName}</span>}
          <span className="cp-chip">Chất lượng: {currentQualityLabel}</span>
          <span className="cp-chip">Tự phát: {settings.autoplay ? "Bật" : "Tắt"}</span>
          {snapshot.cloudSyncedAt && (
            <span key={snapshot.cloudSyncedAt} className="rounded-full bg-green-500/20 px-2 py-0.5 text-xs text-green-400">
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
          onClick={() => { void handleDownloadOffline(); }}
          disabled={snapshot.isDownloadingOffline}
          className="cp-btn cp-btn-secondary"
        >
          {snapshot.isDownloadingOffline ? "Đang tải..." : "Tải về offline"}
        </button>
      </div>

      {snapshot.offlineMessage && (
        <div className="cp-panel px-4 py-3 text-sm text-slate-200">
          {snapshot.offlineMessage}
        </div>
      )}

      {playerError && <div className="cp-error">{playerError}</div>}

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

      {snapshot.qualityOptions.length > 0 && (
        <div className="cp-panel space-y-3 p-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chất lượng</label>
              <div className="flex flex-wrap gap-1">
                <button
                  onClick={() => handleQualityChange(-1)}
                  className={`cp-btn text-xs ${snapshot.selectedQualityLevel === -1 ? "cp-btn-primary" : "cp-btn-ghost"}`}
                >
                  Tự động
                </button>
                {snapshot.qualityOptions.map((quality, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleQualityChange(idx)}
                    className={`cp-btn text-xs ${snapshot.selectedQualityLevel === idx ? "cp-btn-primary" : "cp-btn-ghost"}`}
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
                onChange={(e) => updateVolume(parseInt(e.target.value, 10))}
                className="cp-range"
              />
            </div>
          </div>
        </div>
      )}

      {autoplayCountdown > 0 && (
        <div className="cp-panel p-4">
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

      {snapshot.session?.streamKind === "embed" ? (
        <div className="cp-media-frame overflow-hidden rounded-2xl p-2">
          <iframe
            src={snapshot.embedUrl}
            className="aspect-video w-full rounded-xl"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            loading="eager"
            referrerPolicy="no-referrer"
            title={`Trình phát ${decodeUnicode(episodeName)}`}
          />
        </div>
      ) : snapshot.session ? (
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
