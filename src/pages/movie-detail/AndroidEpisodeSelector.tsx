import { Link } from "react-router-dom";
import type { PlayerServer } from "../../domain/media/playback-sources";
import { isPlayableEpisode } from "../../domain/media/playback-sources";
import { formatEpisodeLabel } from "../../services/text";
import type { EpisodeItem } from "../../types/movie";

const ANDROID_EPISODE_WINDOW_SIZE = 60;
const ANDROID_LARGE_EPISODE_RANGE_SIZE = 100;
const ANDROID_LARGE_EPISODE_THRESHOLD = 180;

interface AndroidEpisodeSelectorProps {
  servers: PlayerServer[];
  selectedServerName: string;
  totalPlayableEpisodes: number;
  downloadMessage: string;
  windowStart: number;
  jumpInput: string;
  onSelectServer: (serverName: string) => void;
  onWindowStartChange: (start: number) => void;
  onJumpInputChange: (value: string) => void;
  buildEpisodePlayerHref: (serverName: string, episode: EpisodeItem) => string;
}

interface EpisodeWindow {
  start: number;
  end: number;
  size: number;
}

function getEpisodeRanges(totalEpisodes: number) {
  return Array.from({ length: Math.ceil(totalEpisodes / ANDROID_LARGE_EPISODE_RANGE_SIZE) }, (_, index) => {
    const start = index * ANDROID_LARGE_EPISODE_RANGE_SIZE;
    return {
      start,
      end: Math.min(totalEpisodes, start + ANDROID_LARGE_EPISODE_RANGE_SIZE),
    };
  });
}

function getEpisodeWindow(totalEpisodes: number, windowStart: number): EpisodeWindow {
  const useLargeEpisodeNavigator = totalEpisodes >= ANDROID_LARGE_EPISODE_THRESHOLD;
  const size = useLargeEpisodeNavigator
    ? ANDROID_EPISODE_WINDOW_SIZE
    : Math.max(ANDROID_EPISODE_WINDOW_SIZE, totalEpisodes || ANDROID_EPISODE_WINDOW_SIZE);
  const start = Math.min(Math.max(0, windowStart), Math.max(0, totalEpisodes - size));
  return { start, end: Math.min(totalEpisodes, start + size), size };
}

function AndroidServerChips({
  servers,
  selectedServerName,
  onSelectServer,
}: Pick<AndroidEpisodeSelectorProps, "servers" | "selectedServerName" | "onSelectServer">) {
  if (servers.length <= 1) return null;

  return (
    <div className="cp-android-server-chips" aria-label="Chọn server phát">
      {servers.map((server) => {
        const active = server.name === selectedServerName;
        const playableCount = server.items.filter(isPlayableEpisode).length;
        return (
          <button
            key={server.name}
            type="button"
            aria-pressed={active}
            onClick={() => onSelectServer(server.name)}
            className={`cp-android-server-chip ${active ? "is-active" : ""}`}
          >
            <span>{server.name}</span>
            <small>{playableCount} tập</small>
          </button>
        );
      })}
    </div>
  );
}

function AndroidLargeEpisodeNavigator({
  totalEpisodes,
  activeWindow,
  jumpInput,
  onWindowStartChange,
  onJumpInputChange,
}: {
  totalEpisodes: number;
  activeWindow: EpisodeWindow;
  jumpInput: string;
  onWindowStartChange: (start: number) => void;
  onJumpInputChange: (value: string) => void;
}) {
  if (totalEpisodes < ANDROID_LARGE_EPISODE_THRESHOLD) return null;

  const jumpToEpisode = () => {
    const parsed = Number(jumpInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const clampedTarget = Math.min(totalEpisodes, Math.max(1, parsed));
    onWindowStartChange(Math.floor((clampedTarget - 1) / activeWindow.size) * activeWindow.size);
    onJumpInputChange(String(clampedTarget));
  };

  return (
    <div className="cp-android-episode-jump-card mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Nhảy tới tập</span>
          <input
            type="number"
            min={1}
            max={totalEpisodes}
            value={jumpInput}
            onChange={(event) => onJumpInputChange(event.target.value)}
            className="cp-input h-11 w-full"
            placeholder={`1 - ${totalEpisodes}`}
            aria-label="Nhảy tới tập"
          />
        </label>
        <button type="button" onClick={jumpToEpisode} className="cp-btn cp-btn-primary min-h-11 px-4 text-sm">
          Đi tới
        </button>
      </div>
      <p className="mt-2 text-[11px] text-slate-400">
        Đang xem cửa sổ tập {activeWindow.start + 1}-{activeWindow.end} trong tổng {totalEpisodes} tập.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {getEpisodeRanges(totalEpisodes).map((range) => {
          const active = activeWindow.start >= range.start && activeWindow.start < range.end;
          return (
            <button
              key={`${range.start}-${range.end}`}
              type="button"
              onClick={() => onWindowStartChange(range.start)}
              className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              {range.start + 1}-{range.end}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function AndroidEpisodeGrid({
  serverName,
  episodes,
  activeWindow,
  buildEpisodePlayerHref,
}: {
  serverName: string;
  episodes: EpisodeItem[];
  activeWindow: EpisodeWindow;
  buildEpisodePlayerHref: (serverName: string, episode: EpisodeItem) => string;
}) {
  const visibleEpisodes = episodes.slice(activeWindow.start, activeWindow.end);
  if (episodes.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
        Chưa có tập khả dụng trên server này.
      </div>
    );
  }

  return (
    <div className="cp-android-episode-grid">
      {visibleEpisodes.map((episode, index) => {
        const absoluteIndex = activeWindow.start + index;
        return (
          <Link
            key={`${serverName}-${episode.slug || episode.name || absoluteIndex}`}
            to={buildEpisodePlayerHref(serverName, episode)}
            className="cp-android-episode-card"
          >
            {formatEpisodeLabel(episode.name || `Tập ${absoluteIndex + 1}`)}
          </Link>
        );
      })}
    </div>
  );
}

export function AndroidEpisodeSelector({
  servers,
  selectedServerName,
  totalPlayableEpisodes,
  downloadMessage,
  windowStart,
  jumpInput,
  onSelectServer,
  onWindowStartChange,
  onJumpInputChange,
  buildEpisodePlayerHref,
}: AndroidEpisodeSelectorProps) {
  const selectedServer = servers.find((server) => server.name === selectedServerName) || servers[0] || null;
  const episodes = selectedServer?.items.filter(isPlayableEpisode) || [];
  const activeWindow = getEpisodeWindow(episodes.length, windowStart);

  return (
    <div id="danh-sach-tap" className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "40ms" }}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="cp-eyebrow">Phát ngay</p>
          <h2 id="danh-sach-tap-title" className="cp-title-section mt-1">Danh sách tập</h2>
        </div>
        <span className="cp-chip">{totalPlayableEpisodes} tập</span>
      </div>

      <AndroidServerChips servers={servers} selectedServerName={selectedServer?.name || ""} onSelectServer={onSelectServer} />

      {downloadMessage && (
        <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-200">
          {downloadMessage}
        </p>
      )}

      <AndroidLargeEpisodeNavigator
        totalEpisodes={episodes.length}
        activeWindow={activeWindow}
        jumpInput={jumpInput}
        onWindowStartChange={onWindowStartChange}
        onJumpInputChange={onJumpInputChange}
      />

      <div className="mt-4">
        <AndroidEpisodeGrid
          serverName={selectedServer?.name || ""}
          episodes={episodes}
          activeWindow={activeWindow}
          buildEpisodePlayerHref={buildEpisodePlayerHref}
        />
      </div>
    </div>
  );
}
