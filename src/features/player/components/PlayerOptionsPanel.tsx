import { formatEpisodeLabel } from "../../../services/text";
import type { PlayerServer } from "../../../domain/media/playback-sources";
import type { EpisodeItem } from "../../../types/movie";
import type { PlayerKind, QualityOption } from "../../../pages/player-runtime/types";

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
  onJumpToEpisode: (episode: EpisodeItem, serverName: string) => void;
  onQualityChange: (levelIndex: number) => void;
  onCloseSheet: () => void;
  onOpenDownloadedEpisode: () => void;
  onDownloadCurrentEpisode: () => void;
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
  onJumpToEpisode,
  onQualityChange,
  onCloseSheet,
  onOpenDownloadedEpisode,
  onDownloadCurrentEpisode,
}: PlayerOptionsPanelProps) {
  const handleServerChange = (serverName: string) => {
    onChangeServer(serverName);
    if (isAndroidCompact) onCloseSheet();
  };
  const handleQualityChange = (levelIndex: number) => {
    onQualityChange(levelIndex);
    if (isAndroidCompact) onCloseSheet();
  };
  const handleJumpToEpisode = (episode: EpisodeItem, serverName: string) => {
    onJumpToEpisode(episode, serverName);
    if (isAndroidCompact) onCloseSheet();
  };

  return (
    <div className={`cp-soft-list ${compact ? "cp-soft-list--player-sheet" : ""}`}>
      {isAndroidCompact && (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Đang phát</p>
              <h3 className="mt-1 text-sm font-semibold text-white">{formatEpisodeLabel(episodeName)}</h3>
              <p className="mt-1 text-xs text-slate-400">{movieTitle}</p>
            </div>
            <span className="text-[11px] text-slate-500">{Math.floor(progressPercent)}%</span>
          </div>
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

      {availableServers.length > 0 && (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Chọn tập / Server / Chất lượng</p>
            {currentServer && <span className="text-[11px] text-slate-500">{currentServer.items.length} tập</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {availableServers.map((server) => {
              const active = server.name === (currentServer?.name || "");
              return (
                <button
                  key={server.name}
                  type="button"
                  onClick={() => handleServerChange(server.name)}
                  aria-label={`Chọn ${server.name}`}
                  className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                >
                  {server.name}
                </button>
              );
            })}
          </div>
          {currentServer && (
            <div className={compact ? "cp-episode-grid cp-episode-grid-compact" : "cp-episode-grid"}>
              {currentServer.items.map((ep, index) => {
                const active = (ep.slug && ep.slug === episodeSlug) || ep.name === episodeName;
                const canPlay = ep.link_embed || ep.link_m3u8;
                const label = formatEpisodeLabel(ep.name || `Tập ${index + 1}`);
                return canPlay ? (
                  <button
                    key={`${currentServer.name}-${ep.name}-${index}`}
                    type="button"
                    onClick={() => handleJumpToEpisode(ep, currentServer.name)}
                    aria-label={`Phát ${label}`}
                    className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                  >
                    {label}
                  </button>
                ) : (
                  <span key={`${currentServer.name}-${ep.name}-${index}`} className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs text-slate-200">
                    {label}
                  </span>
                );
              })}
            </div>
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

      {isAndroidCompact && (
        <div className="cp-control-slab space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Tải tập hiện tại</p>
            {currentOfflineCompleted && <span className="text-[11px] text-emerald-300">Đã tải</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            {canOpenCurrentOfflineItem && (
              <button
                type="button"
                onClick={onOpenDownloadedEpisode}
                disabled={downloadBusy}
                className="cp-btn cp-btn-primary text-xs"
              >
                {downloadBusy ? "Đang mở..." : "Mở file"}
              </button>
            )}
            {canDownloadCurrentEpisode && (
              <button
                type="button"
                onClick={onDownloadCurrentEpisode}
                disabled={downloadBusy}
                className="cp-btn cp-btn-ghost text-xs"
              >
                {downloadBusy ? "Đang tải..." : "Tải tập này"}
              </button>
            )}
          </div>
          {downloadMessage && <p className="text-[11px] text-slate-400">{downloadMessage}</p>}
        </div>
      )}
    </div>
  );
}
