import { useEffect, useMemo, useRef, useState } from "react";
import type { PlayerServer } from "../../../domain/media/playback-sources";
import { formatEpisodeLabel } from "../../../services/text";
import type { EpisodeItem } from "../../../types/movie";
import {
  ANDROID_INLINE_EPISODE_RANGE_SIZE,
  buildEpisodeRanges,
  findCurrentEpisodeIndex,
} from "./episode-window";
import "../../android-design-system/android-screen.css";
import "./AndroidPlayerPanel.css";

interface AndroidEpisodePickerProps {
  server: PlayerServer;
  episodeName: string;
  episodeSlug: string;
  sourceLabel: string;
  onJumpToEpisode: (episode: EpisodeItem, serverName: string) => void;
  onOpenOptions: () => void;
}

function EpisodeButton({ episode, index, active, onSelect }: {
  episode: EpisodeItem;
  index: number;
  active: boolean;
  onSelect: () => void;
}) {
  const label = formatEpisodeLabel(episode.name || `Tập ${index + 1}`);
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={!episode.link_embed && !episode.link_m3u8}
      className="cp-android-screen-episode"
      aria-label={`Phát ${label}`}
      aria-current={active ? "true" : undefined}
    >
      {label.replace(/^Tập\s+/, "")}
    </button>
  );
}

export function AndroidEpisodePicker({
  server,
  episodeName,
  episodeSlug,
  sourceLabel,
  onJumpToEpisode,
  onOpenOptions,
}: AndroidEpisodePickerProps) {
  const { items } = server;
  const currentIndex = useMemo(
    () => findCurrentEpisodeIndex(items, episodeName, episodeSlug),
    [items, episodeName, episodeSlug]
  );
  const ranges = useMemo(() => buildEpisodeRanges(items.length, ANDROID_INLINE_EPISODE_RANGE_SIZE), [items.length]);
  const currentRange = Math.floor(Math.max(currentIndex, 0) / ANDROID_INLINE_EPISODE_RANGE_SIZE);
  const [selectedRange, setSelectedRange] = useState(currentRange);
  useEffect(() => setSelectedRange(currentRange), [currentRange, server.name]);
  const rangesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Chỉ cuộn ngang trong hàng nhóm tập; scrollIntoView có thể kéo cả trang đi.
    const row = rangesRef.current;
    const chip = row?.children[selectedRange] as HTMLElement | undefined;
    if (row && chip) row.scrollLeft = chip.offsetLeft - row.offsetLeft - (row.clientWidth - chip.clientWidth) / 2;
  }, [selectedRange]);
  const range = ranges[selectedRange] ?? ranges[0];
  if (!range) return null;

  return (
    <section className="cp-android-screen-section" aria-label="Chọn tập">
      <div className="cp-android-screen-heading">
        <h2 className="cp-android-screen-heading-text">Chọn tập</h2>
        <button type="button" onClick={onOpenOptions} className="cp-android-screen-link" aria-label="Đổi nguồn và chất lượng">
          <span>{sourceLabel || server.name}</span> ▾
        </button>
      </div>
      {ranges.length > 1 && (
        <div ref={rangesRef} className="cp-android-screen-ranges" role="group" aria-label="Nhóm tập">
          {ranges.map((item, index) => (
            <button
              key={item.start}
              type="button"
              onClick={() => setSelectedRange(index)}
              className="cp-android-screen-range"
              aria-pressed={item === range}
            >
              {item.start + 1}-{item.end}
            </button>
          ))}
        </div>
      )}
      <div className="cp-android-screen-episodes">
        {items.slice(range.start, range.end).map((episode, offset) => {
          const index = range.start + offset;
          return (
            <EpisodeButton
              key={`${server.name}-${index}`}
              episode={episode}
              index={index}
              active={index === currentIndex}
              onSelect={() => onJumpToEpisode(episode, server.name)}
            />
          );
        })}
      </div>
    </section>
  );
}
