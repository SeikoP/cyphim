import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { PlayerServer } from "../../domain/media/playback-sources";
import { isPlayableEpisode } from "../../domain/media/playback-sources";
import { buildEpisodeRanges, findCurrentEpisodeIndex } from "../../features/player/components/episode-window";
import { getContinueProgressPercent, isContinueCompleted } from "../../services/continue-progress";
import type { ContinueWatchingItem } from "../../services/library";
import { formatEpisodeLabel } from "../../services/text";
import type { EpisodeItem } from "../../types/movie";
import { SourceServerSelector } from "./SourceServerSelector";
import { choosePreferredSourceServerName } from "./source-server-groups";
import "../../features/android-design-system/android-screen.css";

const EPISODE_RANGE_SIZE = 40;
const JUMP_THRESHOLD = 180;

export type EpisodeDownloadState = "none" | "downloading" | "completed" | "unavailable";

interface EpisodeDownloadControls {
  active: boolean;
  getState: (serverName: string, episode: EpisodeItem) => EpisodeDownloadState;
  onDownload: (serverName: string, episode: EpisodeItem) => void;
}

interface AndroidEpisodeSelectorProps {
  servers: PlayerServer[];
  selectedServerName: string;
  history: ContinueWatchingItem[];
  /** Tập mà nút xem chính sẽ phát. */
  currentEpisode?: EpisodeItem;
  download: EpisodeDownloadControls;
  downloadMessage: string;
  onSelectServer: (serverName: string) => void;
  buildEpisodePlayerHref: (serverName: string, episode: EpisodeItem) => string;
}

const DOWNLOAD_STATE_LABELS: Record<EpisodeDownloadState, string> = {
  none: "",
  downloading: "đang tải",
  completed: "đã tải",
  unavailable: "không tải được",
};

function EpisodeTile({ episode, index, item, current, serverName, download, href }: {
  episode: EpisodeItem;
  index: number;
  item?: ContinueWatchingItem;
  current: boolean;
  serverName: string;
  download: EpisodeDownloadControls;
  href: string;
}) {
  const label = formatEpisodeLabel(episode.name || `Tập ${index + 1}`);
  const shortLabel = label.replace(/^Tập\s+/, "");
  if (download.active) {
    const state = download.getState(serverName, episode);
    return (
      <button
        type="button"
        disabled={state !== "none"}
        onClick={() => download.onDownload(serverName, episode)}
        className="cp-android-screen-episode"
        aria-label={[`Tải ${label}`, DOWNLOAD_STATE_LABELS[state]].filter(Boolean).join(", ")}
      >
        {state === "completed" ? `${shortLabel} ✓` : state === "downloading" ? `${shortLabel} …` : shortLabel}
      </button>
    );
  }

  const seen = item ? isContinueCompleted(item) : false;
  const progress = item && !seen ? getContinueProgressPercent(item) : null;
  return (
    <Link
      to={href}
      className={`cp-android-screen-episode${seen ? " is-seen" : ""}`}
      aria-label={[label, seen ? "đã xem" : progress !== null ? "đang xem dở" : ""].filter(Boolean).join(", ")}
      aria-current={current ? "true" : undefined}
    >
      {shortLabel}
      {progress !== null && !current && (
        <span className="cp-android-screen-progress"><span style={{ width: `${progress}%` }} /></span>
      )}
    </Link>
  );
}

function EpisodeJump({ total, onJump }: { total: number; onJump: (episodeNumber: number) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      className="cp-android-screen-actions"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = Number(value);
        if (Number.isFinite(parsed) && parsed > 0) onJump(Math.min(total, Math.floor(parsed)));
      }}
    >
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={total}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="cp-input min-w-0 flex-1"
        placeholder={`Tìm tập 1 - ${total}`}
        aria-label="Nhảy tới tập"
      />
      <button type="submit" className="cp-android-screen-action">Đi tới</button>
    </form>
  );
}

function EpisodeRanges({ ranges, selected, onSelect }: {
  ranges: Array<{ start: number; end: number }>;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rowRef.current;
    const chip = row?.children[selected] as HTMLElement | undefined;
    if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.clientWidth) / 2;
  }, [selected]);
  return (
    <div ref={rowRef} className="cp-android-screen-ranges" role="group" aria-label="Nhóm tập">
      {ranges.map((range, index) => (
        <button key={range.start} type="button" aria-pressed={index === selected} onClick={() => onSelect(index)} className="cp-android-screen-range">
          {range.start + 1}-{range.end}
        </button>
      ))}
    </div>
  );
}

function EpisodeGrid({ server, history, currentEpisode, download, buildEpisodePlayerHref }: Pick<
  AndroidEpisodeSelectorProps, "history" | "currentEpisode" | "download" | "buildEpisodePlayerHref"
> & { server: PlayerServer }) {
  const episodes = useMemo(() => server.items.filter(isPlayableEpisode), [server]);
  const itemByIndex = useMemo(() => {
    const result = new Map<number, ContinueWatchingItem>();
    // Lịch sử xếp mới trước, nên giữ mốc đầu tiên gặp cho mỗi tập.
    history.forEach((item) => {
      const index = findCurrentEpisodeIndex(episodes, item.episodeName, item.episodeSlug || "");
      if (index >= 0 && !result.has(index)) result.set(index, item);
    });
    return result;
  }, [episodes, history]);
  const currentIndex = currentEpisode ? findCurrentEpisodeIndex(episodes, currentEpisode.name, currentEpisode.slug || "") : -1;
  const ranges = useMemo(() => buildEpisodeRanges(episodes.length, EPISODE_RANGE_SIZE), [episodes.length]);
  const [selected, setSelected] = useState(() => Math.floor(Math.max(currentIndex, 0) / EPISODE_RANGE_SIZE));
  const range = ranges[selected] ?? ranges[0];
  if (!range) return <p className="cp-android-screen-meta">Chưa có tập khả dụng trên nguồn này.</p>;

  return (
    <>
      {episodes.length >= JUMP_THRESHOLD && (
        <EpisodeJump total={episodes.length} onJump={(number) => setSelected(Math.floor((number - 1) / EPISODE_RANGE_SIZE))} />
      )}
      {ranges.length > 1 && <EpisodeRanges ranges={ranges} selected={selected} onSelect={setSelected} />}
      <ul className="cp-android-screen-episodes" aria-label="Các tập khả dụng">
        {episodes.slice(range.start, range.end).map((episode, offset) => {
          const index = range.start + offset;
          return (
            <li key={`${episode.slug || episode.name}-${index}`} className="grid min-w-0">
              <EpisodeTile
                episode={episode}
                index={index}
                item={itemByIndex.get(index)}
                current={index === currentIndex}
                serverName={server.name}
                download={download}
                href={buildEpisodePlayerHref(server.name, episode)}
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function AndroidEpisodeSelector({ servers, selectedServerName, onSelectServer, downloadMessage, ...grid }: AndroidEpisodeSelectorProps) {
  const resolvedServerName = choosePreferredSourceServerName(servers, selectedServerName);
  const selectedServer = servers.find((server) => server.name === resolvedServerName);
  const total = selectedServer?.items.filter(isPlayableEpisode).length ?? 0;

  return (
    <section id="danh-sach-tap" aria-label="Danh sách tập" className="cp-android-screen-section">
      <p className="cp-android-screen-meta" role="status">
        {downloadMessage || (grid.download.active ? "Chạm vào tập bạn muốn tải về máy." : `${total} tập xem được`)}
      </p>
      <SourceServerSelector servers={servers} selectedServerName={selectedServer?.name || ""} onSelectServer={onSelectServer} />
      {selectedServer
        ? <EpisodeGrid key={selectedServer.name} server={selectedServer} {...grid} />
        : <p className="cp-android-screen-meta">Phim này chưa có nguồn phát.</p>}
    </section>
  );
}
