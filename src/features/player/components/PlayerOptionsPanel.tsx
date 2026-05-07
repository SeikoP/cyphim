import { useEffect, useMemo, useState } from "react";
import { formatEpisodeLabel } from "../../../services/text";
import {
  hasDirectPlaybackSource,
  hasEmbedPlaybackSource,
  type PlaybackSourcePreference,
  type PlayerServer,
} from "../../../domain/media/playback-sources";
import type { EpisodeItem } from "../../../types/movie";
import type { PlayerKind, QualityOption } from "../../../pages/player-runtime/types";
import { IconDownload } from "./PlayerIcons";
import {
  ANDROID_EPISODE_RANGE_SIZE,
  ANDROID_EPISODE_WINDOW_SIZE,
  ANDROID_LARGE_EPISODE_THRESHOLD,
  buildEpisodeRanges,
  clampEpisodeWindowStart,
  getEpisodeWindowStartForIndex,
} from "./episode-window";

const EPISODE_PAGE_SIZE = 40;

interface PlayerOptionsPanelProps {
  compact?: boolean;
  isAndroidCompact: boolean;
  episodeName: string;
  episodeSlug: string;
  movieTitle: string;
  progressPercent: number;
  infoChips: string[];
  downloadMessage: string;
  embedResumeMessage: string;
  availableServers: PlayerServer[];
  currentServer?: PlayerServer;
  playerKind: PlayerKind;
  qualityOptions: QualityOption[];
  selectedQualityLevel: number;
  downloadBusy: boolean;
  currentOfflineCompleted: boolean;
  canOpenCurrentOfflineItem: boolean;
  canDownloadCurrentEpisode: boolean;
  onChangeServer: (serverName: string) => void;
  onChangeSourcePreference: (preference: PlaybackSourcePreference) => void;
  onJumpToEpisode: (episode: EpisodeItem, serverName: string) => void;
  onQualityChange: (levelIndex: number) => void;
  onCloseSheet: () => void;
  onOpenDownloadedEpisode: () => void;
  onDownloadCurrentEpisode: () => void;
}

function getEpisodePageIndex(episodeIndex: number): number {
  return episodeIndex > 0 ? Math.floor(episodeIndex / EPISODE_PAGE_SIZE) : 0;
}

export function PlayerOptionsPanel({
  compact = false,
  isAndroidCompact,
  episodeName,
  episodeSlug,
  movieTitle,
  progressPercent,
  infoChips,
  downloadMessage,
  embedResumeMessage,
  availableServers,
  currentServer,
  playerKind,
  qualityOptions,
  selectedQualityLevel,
  downloadBusy,
  currentOfflineCompleted,
  canOpenCurrentOfflineItem,
  canDownloadCurrentEpisode,
  onChangeServer,
  onChangeSourcePreference,
  onJumpToEpisode,
  onQualityChange,
  onCloseSheet,
  onOpenDownloadedEpisode,
  onDownloadCurrentEpisode,
}: PlayerOptionsPanelProps) {
  const currentEpisodeIndex = useMemo(() => {
    if (!currentServer) return -1;
    return currentServer.items.findIndex((ep) => (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName);
  }, [currentServer, episodeName, episodeSlug]);
  const [episodePageIndex, setEpisodePageIndex] = useState(() => getEpisodePageIndex(currentEpisodeIndex));
  const totalEpisodes = currentServer?.items.length ?? 0;
  const [androidEpisodeWindowStart, setAndroidEpisodeWindowStart] = useState(() => (
    getEpisodeWindowStartForIndex(totalEpisodes, currentEpisodeIndex, ANDROID_EPISODE_WINDOW_SIZE)
  ));
  const [androidEpisodeJumpInput, setAndroidEpisodeJumpInput] = useState(() => (
    currentEpisodeIndex >= 0 ? String(currentEpisodeIndex + 1) : ""
  ));
  const episodePageCount = currentServer ? Math.ceil(totalEpisodes / EPISODE_PAGE_SIZE) : 0;
  const shouldPageEpisodes = episodePageCount > 1;
  const shouldUseAndroidWindowing = isAndroidCompact && totalEpisodes >= ANDROID_LARGE_EPISODE_THRESHOLD;
  const currentEpisode = useMemo(() => (
    currentEpisodeIndex >= 0 && currentServer
      ? currentServer.items[currentEpisodeIndex]
      : undefined
  ), [currentEpisodeIndex, currentServer]);
  const sourceOptions = useMemo(() => {
    if (!currentEpisode) return [];
    const options: Array<{ key: PlaybackSourcePreference; label: string }> = [];
    if (hasDirectPlaybackSource(currentEpisode)) {
      options.push({ key: "direct", label: "M3U8" });
    }
    if (hasEmbedPlaybackSource(currentEpisode)) {
      options.push({ key: "embed", label: "Embed" });
    }
    return options;
  }, [currentEpisode]);
  const selectedSourcePreference: PlaybackSourcePreference = playerKind === "embed" ? "embed" : "direct";
  const visibleEpisodeStart = shouldUseAndroidWindowing
    ? clampEpisodeWindowStart(totalEpisodes, ANDROID_EPISODE_WINDOW_SIZE, androidEpisodeWindowStart)
    : shouldPageEpisodes
      ? episodePageIndex * EPISODE_PAGE_SIZE
      : 0;
  const visibleEpisodeItems = useMemo(() => {
    if (!currentServer) return [];
    if (shouldUseAndroidWindowing) {
      return currentServer.items.slice(visibleEpisodeStart, visibleEpisodeStart + ANDROID_EPISODE_WINDOW_SIZE);
    }
    if (!shouldPageEpisodes) return currentServer.items;
    return currentServer.items.slice(visibleEpisodeStart, visibleEpisodeStart + EPISODE_PAGE_SIZE);
  }, [currentServer, shouldPageEpisodes, shouldUseAndroidWindowing, visibleEpisodeStart]);
  const activeAndroidWindowEnd = Math.min(totalEpisodes, visibleEpisodeStart + ANDROID_EPISODE_WINDOW_SIZE);
  const androidEpisodeRanges = useMemo(
    () => shouldUseAndroidWindowing ? buildEpisodeRanges(totalEpisodes, ANDROID_EPISODE_RANGE_SIZE) : [],
    [shouldUseAndroidWindowing, totalEpisodes]
  );

  useEffect(() => {
    setEpisodePageIndex(getEpisodePageIndex(currentEpisodeIndex));
    setAndroidEpisodeWindowStart(getEpisodeWindowStartForIndex(totalEpisodes, currentEpisodeIndex, ANDROID_EPISODE_WINDOW_SIZE));
    setAndroidEpisodeJumpInput(currentEpisodeIndex >= 0 ? String(currentEpisodeIndex + 1) : "");
  }, [currentEpisodeIndex, currentServer?.name, totalEpisodes]);

  const handleServerChange = (serverName: string) => {
    onChangeServer(serverName);
    if (isAndroidCompact) onCloseSheet();
  };
  const handleQualityChange = (levelIndex: number) => {
    onQualityChange(levelIndex);
    if (isAndroidCompact) onCloseSheet();
  };
  const handleSourcePreferenceChange = (preference: PlaybackSourcePreference) => {
    onChangeSourcePreference(preference);
    if (isAndroidCompact) onCloseSheet();
  };
  const handleJumpToEpisode = (episode: EpisodeItem, serverName: string) => {
    onJumpToEpisode(episode, serverName);
    if (isAndroidCompact) onCloseSheet();
  };
  const handleAndroidEpisodeJump = () => {
    const parsed = Number(androidEpisodeJumpInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const clampedEpisodeNumber = Math.min(totalEpisodes, Math.max(1, Math.floor(parsed)));
    setAndroidEpisodeWindowStart(getEpisodeWindowStartForIndex(totalEpisodes, clampedEpisodeNumber - 1, ANDROID_EPISODE_WINDOW_SIZE));
    setAndroidEpisodeJumpInput(String(clampedEpisodeNumber));
  };
  const canUseDownloadAction = canOpenCurrentOfflineItem || canDownloadCurrentEpisode;
  const downloadActionLabel = canOpenCurrentOfflineItem
    ? (downloadBusy ? "Đang mở..." : "Mở file đã tải")
    : currentOfflineCompleted
      ? "Đã tải xong"
      : downloadBusy
        ? "Đang tải..."
        : "Tải tập này";
  const downloadActionHint = canOpenCurrentOfflineItem
    ? "Phát bản đã tải bằng trình phát Android."
    : currentOfflineCompleted
      ? "Tập này đã có trong bộ nhớ máy."
      : canDownloadCurrentEpisode
        ? "Lưu tập hiện tại để xem offline."
        : "Nguồn hiện tại chưa hỗ trợ tải offline.";
  const handleDownloadAction = () => {
    if (canOpenCurrentOfflineItem) {
      onOpenDownloadedEpisode();
      return;
    }
    if (canDownloadCurrentEpisode) {
      onDownloadCurrentEpisode();
    }
  };

  return (
    <div className={`cp-soft-list ${compact ? "cp-soft-list--player-sheet" : ""}`}>
      {isAndroidCompact && (
        <div className="cp-control-slab cp-player-options-now cp-player-options-now--compact">
          <div className="cp-player-options-now__main">
            <div className="min-w-0">
              <p className="cp-player-options-now__eyebrow">Đang phát</p>
              <h3 className="cp-player-options-now__episode">{formatEpisodeLabel(episodeName)}</h3>
              <p className="cp-player-options-now__title">{movieTitle}</p>
            </div>
            <span className="cp-player-options-progress">{Math.floor(progressPercent)}%</span>
          </div>
          <div className="cp-player-options-download-card">
            <div className="cp-player-options-download-card__copy">
              <span className="cp-player-options-download-card__icon" aria-hidden="true">
                <IconDownload className="cp-player-svg-icon cp-player-svg-icon--md" />
              </span>
              <div>
                <p className="text-xs font-semibold text-white">Tải tập hiện tại</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{downloadActionHint}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadAction}
              disabled={!canUseDownloadAction || downloadBusy}
              className="cp-btn cp-btn-primary cp-player-options-download-card__button text-xs"
            >
              {downloadActionLabel}
            </button>
          </div>
          {(infoChips.length > 0 || downloadMessage || embedResumeMessage) && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {infoChips.map((chip) => (
                  <span key={chip} className="cp-chip">{chip}</span>
                ))}
              </div>
              {(downloadMessage || embedResumeMessage) && (
                <details className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <summary className="cursor-pointer list-none text-[11px] font-medium text-slate-400">Chi tiết phát</summary>
                  <div className="mt-2 space-y-1 text-[11px] text-slate-400">
                    {downloadMessage && <p>{downloadMessage}</p>}
                    {embedResumeMessage && <p>{embedResumeMessage}</p>}
                  </div>
                </details>
              )}
            </div>
          )}
        </div>
      )}

      {availableServers.length > 0 && (
        <div className="cp-control-slab cp-player-options-panel">
          <div className="cp-player-options-toolbar">
            <div className="min-w-0">
              <p className="cp-player-options-eyebrow">Chọn tập / Server / Chất lượng</p>
              {currentServer && <p className="cp-player-options-summary">{currentServer.name} · {currentServer.items.length} tập</p>}
            </div>
            <div className="cp-player-options-controls">
              <label className="cp-player-options-field">
                <span>Server</span>
                <select
                  value={currentServer?.name || ""}
                  onChange={(event) => handleServerChange(event.target.value)}
                  className="cp-player-options-select"
                  aria-label="Chọn server phát"
                >
                  {availableServers.map((server) => (
                    <option key={server.name} value={server.name}>
                      {server.name}
                    </option>
                  ))}
                </select>
              </label>
              {sourceOptions.length > 1 && (
                <div className="cp-player-options-field">
                  <span>Nguồn</span>
                  <div className="cp-player-options-segments" role="group" aria-label="Nguồn phát">
                    {sourceOptions.map((option) => (
                      <button
                        key={`${currentServer?.name || "current"}-${option.key}`}
                        type="button"
                        onClick={() => handleSourcePreferenceChange(option.key)}
                        className={`cp-player-options-segment ${selectedSourcePreference === option.key ? "is-active" : ""}`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
          {currentServer && (
            <>
              {shouldUseAndroidWindowing ? (
                <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="min-w-0 flex-1">
                      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Nhảy tới tập</span>
                      <input
                        type="number"
                        min={1}
                        max={totalEpisodes}
                        value={androidEpisodeJumpInput}
                        onChange={(event) => setAndroidEpisodeJumpInput(event.target.value)}
                        className="cp-input h-11 w-full"
                        placeholder={`1 - ${totalEpisodes}`}
                        aria-label="Nhảy tới tập"
                      />
                    </label>
                    <button type="button" onClick={handleAndroidEpisodeJump} className="cp-btn cp-btn-primary min-h-11 px-4 text-sm">
                      Đi tới
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>
                      Cửa sổ tập {visibleEpisodeStart + 1}-{activeAndroidWindowEnd} / {totalEpisodes}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAndroidEpisodeWindowStart((current) => clampEpisodeWindowStart(
                          totalEpisodes,
                          ANDROID_EPISODE_WINDOW_SIZE,
                          current - ANDROID_EPISODE_WINDOW_SIZE
                        ))}
                        disabled={visibleEpisodeStart <= 0}
                        className="cp-btn cp-btn-ghost min-h-9 px-3 py-1 text-[11px] disabled:opacity-40"
                      >
                        Trước
                      </button>
                      <button
                        type="button"
                        onClick={() => setAndroidEpisodeWindowStart((current) => clampEpisodeWindowStart(
                          totalEpisodes,
                          ANDROID_EPISODE_WINDOW_SIZE,
                          current + ANDROID_EPISODE_WINDOW_SIZE
                        ))}
                        disabled={activeAndroidWindowEnd >= totalEpisodes}
                        className="cp-btn cp-btn-ghost min-h-9 px-3 py-1 text-[11px] disabled:opacity-40"
                      >
                        Sau
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {androidEpisodeRanges.map((range) => {
                      const active = visibleEpisodeStart >= range.start && visibleEpisodeStart < range.end;
                      return (
                        <button
                          key={`${currentServer.name}-range-${range.start}-${range.end}`}
                          type="button"
                          onClick={() => setAndroidEpisodeWindowStart(range.start)}
                          className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                        >
                          {range.start + 1}-{range.end}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : shouldPageEpisodes && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
                  <label htmlFor="cp-episode-range" className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Cụm tập
                  </label>
                  <select
                    id="cp-episode-range"
                    value={episodePageIndex}
                    onChange={(event) => setEpisodePageIndex(Number(event.target.value))}
                    className="min-h-[2rem] rounded-lg border border-white/10 bg-slate-950/80 px-2 text-xs font-semibold text-slate-100"
                  >
                    {Array.from({ length: episodePageCount }, (_, pageIndex) => {
                      const start = pageIndex * EPISODE_PAGE_SIZE + 1;
                      const end = Math.min(currentServer.items.length, start + EPISODE_PAGE_SIZE - 1);
                      return (
                        <option key={`${currentServer.name}-episode-page-${pageIndex}`} value={pageIndex}>
                          Tập {start}-{end}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
              <div className={compact ? "cp-episode-grid cp-episode-grid-compact" : "cp-episode-grid"}>
                {visibleEpisodeItems.map((ep, index) => {
                  const absoluteIndex = visibleEpisodeStart + index;
                  const active = (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName;
                  const canPlay = ep.link_embed || ep.link_m3u8;
                  const label = formatEpisodeLabel(ep.name || `Tập ${absoluteIndex + 1}`);
                  return canPlay ? (
                    <button
                      key={`${currentServer.name}-${ep.name}-${absoluteIndex}`}
                      type="button"
                      onClick={() => handleJumpToEpisode(ep, currentServer.name)}
                      aria-label={`Phát ${label}`}
                      className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                    >
                      {label}
                    </button>
                  ) : (
                    <span key={`${currentServer.name}-${ep.name}-${absoluteIndex}`} className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-slate-200">
                      {label}
                    </span>
                  );
                })}
              </div>
            </>
          )}
          {playerKind === "hls" && qualityOptions.length > 1 && (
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
          )}
        </div>
      )}

      {!isAndroidCompact && playerKind === "hls" && qualityOptions.length > 1 && (
        <div className="cp-control-slab space-y-3">
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chất lượng</label>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => onQualityChange(-1)} className={`cp-btn text-xs ${selectedQualityLevel === -1 ? "cp-btn-primary" : "cp-btn-ghost"}`}>
              Tự động
            </button>
            {qualityOptions.map((quality, idx) => (
              <button
                key={idx}
                onClick={() => onQualityChange(idx)}
                className={`cp-btn text-xs ${selectedQualityLevel === idx ? "cp-btn-primary" : "cp-btn-ghost"}`}
                title={quality.bitrate ? `${Math.ceil(quality.bitrate / 1024)} Kbps` : undefined}
              >
                {quality.height}p
              </button>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
