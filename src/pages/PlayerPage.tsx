import Hls from "hls.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { decodeUnicode, getMovieDetail } from "../services/api";
import { upsertContinueWatching } from "../services/library";
import { cloudUpsertWatchHistory } from "../services/cloud";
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

export function PlayerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const embedUrl = searchParams.get("embedUrl") || "";
  const m3u8Url = searchParams.get("m3u8Url") || "";
  const resumeAt = Number(searchParams.get("resumeAt") || "0");
  const movieSlug = searchParams.get("movieSlug") || "unknown";
  const episodeName = searchParams.get("episodeName") || "tap-1";
  const episodeSlug = searchParams.get("episodeSlug") || "";
  const serverName = searchParams.get("serverName") || "";
  const movieName = searchParams.get("movieName") || movieSlug;
  const posterUrl = searchParams.get("posterUrl") || "";

  const [playerError, setPlayerError] = useState<string | null>(null);
  const [resolvedEmbedUrl, setResolvedEmbedUrl] = useState(embedUrl);
  const [resolvedM3u8Url, setResolvedM3u8Url] = useState(m3u8Url);
  const [initialResumeSeconds, setInitialResumeSeconds] = useState(0);
  const [isResolvingSource, setIsResolvingSource] = useState(false);
  const [availableServers, setAvailableServers] = useState<Array<{ name: string; items: EpisodeItem[] }>>([]); 
  const [resolvedServerName, setResolvedServerName] = useState(serverName);
  const videoRef = useRef<HTMLVideoElement>(null);

  const storageKey = useMemo(() => `progress_${movieSlug}_${episodeName}`, [movieSlug, episodeName]);
  const currentTimeRef = useRef(0);
  const lastTickRef = useRef(0);
  const lastSyncedSecondRef = useRef(0);
  const hasDirectSignalRef = useRef(false);
  const lastDirectSignalAtRef = useRef(0);
  const sessionStartedAtRef = useRef(0);
  const authoritativeStartRef = useRef(0);
  const progressSourceRef = useRef<"direct" | "estimated">("estimated");
  // Chỉ bắt đầu ước lượng wall-clock sau ESTIMATED_DELAY_MS để bỏ qua thời gian loading embed.
  const estimatedStartedRef = useRef(false);

  useEffect(() => {
    setResolvedEmbedUrl(embedUrl);
    setResolvedM3u8Url(m3u8Url);
    setResolvedServerName(serverName);
    setPlayerError(null);
  }, [embedUrl, m3u8Url, serverName]);

  useEffect(() => {
    let cancelled = false;

    async function resolveLatestEpisodeSource() {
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
          const bySlug = episodeSlug ? server.items.find((ep) => ep.slug === episodeSlug && ep.link_embed) : undefined;
          const byName = server.items.find((ep) => ep.name === episodeName && ep.link_embed);
          const found = bySlug || byName;
          if (found?.link_embed) {
            selectedServer = server;
            selectedEpisode = found;
            break;
          }
        }

        if (!selectedServer || !selectedEpisode) {
          for (const server of searchOrder) {
            const firstPlayable = server.items.find((ep) => ep.link_embed);
            if (firstPlayable?.link_embed) {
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
  }, [episodeName, episodeSlug, movieSlug, serverName]);

  const currentServer = useMemo(() => {
    if (!availableServers.length) return undefined;
    return availableServers.find((server) => server.name === resolvedServerName) || availableServers[0];
  }, [availableServers, resolvedServerName]);

  const jumpToEpisode = (targetEpisode: EpisodeItem, targetServerName: string) => {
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
  };

  const onChangeServer = (targetName: string) => {
    const targetServer = availableServers.find((server) => server.name === targetName);
    if (!targetServer) return;
    const playable = targetServer.items.find((ep) => ep.link_embed || ep.link_m3u8);
    if (!playable) return;
    jumpToEpisode(playable, targetName);
  };

  useEffect(() => {
    if (!resolvedEmbedUrl && !resolvedM3u8Url) return;

    const saved = Number(localStorage.getItem(storageKey) || "0");
    // Không dùng minimum cứng 5s — dùng đúng thời gian đã lưu hoặc resumeAt.
    const baseTime = Math.max(saved, resumeAt, 0);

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

    const persist = () => {
      const currentTime = Math.max(0, Math.floor(currentTimeRef.current));
      localStorage.setItem(storageKey, String(currentTime));

      const watchItem = {
        movieSlug,
        movieName,
        posterUrl,
        episodeName,
        episodeSlug,
        embedUrl: resolvedEmbedUrl,
        m3u8Url: "",
        currentTime,
        duration: 0,
        progressSource: progressSourceRef.current,
        updatedAt: Date.now()
      };

      // Luôn cập nhật localStorage continue watching mỗi 5s để không mất dữ liệu khi đóng app đột ngột.
      upsertContinueWatching(watchItem, { forceKeep: true });

      // Chỉ sync cloud khi có thay đổi đáng kể để tránh gọi API quá nhiều.
      if (Math.abs(currentTime - lastSyncedSecondRef.current) >= 10) {
        cloudUpsertWatchHistory(watchItem).catch(() => {
          // Không chặn trải nghiệm nếu cloud lỗi.
        });
        lastSyncedSecondRef.current = currentTime;
      }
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
      window.clearInterval(timer);
      const finalWatchItem = {
        movieSlug,
        movieName,
        posterUrl,
        episodeName,
        episodeSlug,
        embedUrl: resolvedEmbedUrl,
        m3u8Url: "",
        currentTime: Math.floor(currentTimeRef.current),
        duration: 0,
        progressSource: progressSourceRef.current,
        updatedAt: Date.now()
      };
      upsertContinueWatching(finalWatchItem, { forceKeep: true });
      cloudUpsertWatchHistory(finalWatchItem).catch(() => {
        // Không chặn trải nghiệm nếu cloud lỗi.
      });
    };
  }, [episodeName, episodeSlug, movieName, movieSlug, posterUrl, resolvedEmbedUrl, resolvedM3u8Url, resumeAt, storageKey]);

  // HLS player cho m3u8 trực tiếp
  useEffect(() => {
    if (!resolvedM3u8Url || resolvedEmbedUrl) return;
    const video = videoRef.current;
    if (!video) return;

    let hls: Hls | null = null;

    const setupHls = () => {
      if (Hls.isSupported()) {
        hls = new Hls({ startPosition: initialResumeSeconds || resumeAt });
        hls.loadSource(resolvedM3u8Url);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          void video.play();
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            setPlayerError(`Lỗi phát video: ${data.details}`);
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

    setupHls();

    return () => {
      hls?.destroy();
    };
  }, [resolvedM3u8Url, resolvedEmbedUrl, initialResumeSeconds, resumeAt]);

  // Tracking thời gian từ video tag (m3u8)
  useEffect(() => {
    if (!resolvedM3u8Url || resolvedEmbedUrl) return;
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
  }, [resolvedM3u8Url, resolvedEmbedUrl]);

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

  return (
    <section className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6 sm:px-8">
      <div>
        <h1 className="mb-2 text-2xl font-bold text-white">Đang xem: {decodeUnicode(episodeName)}</h1>
        <p className="text-sm text-slate-300">Đang phát bằng embed mặc định. Tiến trình ưu tiên theo vị trí phát thực từ player và sẽ fallback ước lượng khi player không gửi dữ liệu.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Link to={movieSlug && movieSlug !== "unknown" ? `/phim/${movieSlug}` : "/"} className="cp-btn cp-btn-ghost">
          Quay lại chi tiết phim
        </Link>
        <Link to="/" className="cp-btn cp-btn-ghost">
          Về trang chủ
        </Link>
      </div>

      {playerError && (
        <div className="cp-error">
          {playerError}
        </div>
      )}

      {isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && (
        <div className="cp-panel px-4 py-5 text-sm text-slate-300">
          Đang tải nguồn phát cho tập này...
        </div>
      )}

      {!isResolvingSource && !resolvedEmbedUrl && !resolvedM3u8Url && (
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

      {resolvedEmbedUrl ? (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-black p-2 shadow-panel">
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
      ) : resolvedM3u8Url ? (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-black p-2 shadow-panel">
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
