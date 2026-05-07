import { useEffect, useMemo, useState } from "react";
import { formatEpisodeLabel } from "../../../services/text";
import type { EpisodeItem } from "../../../types/movie";
import {
  ANDROID_EPISODE_RANGE_SIZE,
  ANDROID_EPISODE_WINDOW_SIZE,
  ANDROID_LARGE_EPISODE_THRESHOLD,
  buildEpisodeRanges,
  clampEpisodeWindowStart,
  getEpisodeWindowStartForIndex,
} from "./episode-window";

interface AndroidEpisodeRailProps {
  serverName: string;
  totalEpisodes: number;
  currentEpisodeIndex: number;
  currentEpisodeName: string;
  currentEpisodeSlug: string;
  episodes: EpisodeItem[];
  shouldShowAllEpisodesEntry: boolean;
  onOpenAllEpisodes: () => void;
  onJumpToEpisode: (episode: EpisodeItem, serverName: string) => void;
}

export function AndroidEpisodeRail({
  serverName,
  totalEpisodes,
  currentEpisodeIndex,
  currentEpisodeName,
  currentEpisodeSlug,
  episodes,
  shouldShowAllEpisodesEntry,
  onOpenAllEpisodes,
  onJumpToEpisode,
}: AndroidEpisodeRailProps) {
  const canUseLargeNavigator = totalEpisodes >= ANDROID_LARGE_EPISODE_THRESHOLD;
  const [windowStart, setWindowStart] = useState(() => getEpisodeWindowStartForIndex(totalEpisodes, currentEpisodeIndex, ANDROID_EPISODE_WINDOW_SIZE));
  const [jumpInput, setJumpInput] = useState(() => currentEpisodeIndex >= 0 ? String(currentEpisodeIndex + 1) : "");

  useEffect(() => {
    setWindowStart(getEpisodeWindowStartForIndex(totalEpisodes, currentEpisodeIndex, ANDROID_EPISODE_WINDOW_SIZE));
    setJumpInput(currentEpisodeIndex >= 0 ? String(currentEpisodeIndex + 1) : "");
  }, [currentEpisodeIndex, serverName, totalEpisodes]);

  const clampedWindowStart = clampEpisodeWindowStart(totalEpisodes, ANDROID_EPISODE_WINDOW_SIZE, windowStart);
  const visibleEpisodes = useMemo(() => (
    canUseLargeNavigator
      ? episodes.slice(clampedWindowStart, clampedWindowStart + ANDROID_EPISODE_WINDOW_SIZE)
      : episodes
  ), [canUseLargeNavigator, clampedWindowStart, episodes]);
  const activeWindowEnd = Math.min(totalEpisodes, clampedWindowStart + ANDROID_EPISODE_WINDOW_SIZE);
  const episodeRanges = useMemo(
    () => canUseLargeNavigator ? buildEpisodeRanges(totalEpisodes, ANDROID_EPISODE_RANGE_SIZE) : [],
    [canUseLargeNavigator, totalEpisodes]
  );

  const handleJumpSubmit = () => {
    const parsed = Number(jumpInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const clampedEpisodeNumber = Math.min(totalEpisodes, Math.max(1, Math.floor(parsed)));
    setWindowStart(getEpisodeWindowStartForIndex(totalEpisodes, clampedEpisodeNumber - 1, ANDROID_EPISODE_WINDOW_SIZE));
    setJumpInput(String(clampedEpisodeNumber));
  };

  const moveWindow = (direction: -1 | 1) => {
    setWindowStart((current) => clampEpisodeWindowStart(
      totalEpisodes,
      ANDROID_EPISODE_WINDOW_SIZE,
      current + direction * ANDROID_EPISODE_WINDOW_SIZE
    ));
  };

  return (
    <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "50ms" }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="cp-eyebrow">Chọn Tập</p>
          <p className="mt-1 text-xs text-slate-400">
            {serverName}
            {currentEpisodeIndex >= 0 ? ` · Tập hiện tại ${currentEpisodeIndex + 1}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="cp-chip">{totalEpisodes} tập</span>
          {shouldShowAllEpisodesEntry && (
            <button type="button" onClick={onOpenAllEpisodes} className="cp-btn cp-btn-ghost min-h-9 px-3 py-1 text-[11px]">
              Tất cả tập
            </button>
          )}
        </div>
      </div>

      {canUseLargeNavigator && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Nhảy tới tập</span>
              <input
                type="number"
                min={1}
                max={totalEpisodes}
                value={jumpInput}
                onChange={(event) => setJumpInput(event.target.value)}
                className="cp-input h-11 w-full"
                placeholder={`1 - ${totalEpisodes}`}
                aria-label="Nhảy tới tập"
              />
            </label>
            <button type="button" onClick={handleJumpSubmit} className="cp-btn cp-btn-primary min-h-11 px-4 text-sm">
              Đi tới
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>
              Đang xem cửa sổ tập {clampedWindowStart + 1}-{activeWindowEnd}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => moveWindow(-1)}
                disabled={clampedWindowStart <= 0}
                className="cp-btn cp-btn-ghost min-h-9 px-3 py-1 text-[11px] disabled:opacity-40"
              >
                Trước
              </button>
              <button
                type="button"
                onClick={() => moveWindow(1)}
                disabled={activeWindowEnd >= totalEpisodes}
                className="cp-btn cp-btn-ghost min-h-9 px-3 py-1 text-[11px] disabled:opacity-40"
              >
                Sau
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {episodeRanges.map((range) => {
              const active = clampedWindowStart >= range.start && clampedWindowStart < range.end;
              return (
                <button
                  key={`${range.start}-${range.end}`}
                  type="button"
                  onClick={() => setWindowStart(range.start)}
                  className={`cp-btn text-xs ${active ? "cp-btn-primary" : "cp-btn-ghost"}`}
                >
                  {range.start + 1}-{range.end}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="cp-episode-rail cp-episode-rail--static mt-3" role="list" aria-label="Danh sách tập chọn nhanh">
        {visibleEpisodes.map((ep, index) => {
          const absoluteIndex = canUseLargeNavigator ? clampedWindowStart + index : index;
          const active = (ep.slug && ep.slug === currentEpisodeSlug) || ep.name === currentEpisodeName;
          const canPlay = ep.link_embed || ep.link_m3u8;
          const label = formatEpisodeLabel(ep.name || `Tập ${absoluteIndex + 1}`);
          return canPlay ? (
            <button
              key={`${serverName}-${ep.name}-${absoluteIndex}-inline`}
              type="button"
              onClick={() => onJumpToEpisode(ep, serverName)}
              aria-label={`Phát ${label}`}
              className={`cp-episode-rail__item ${active ? "cp-episode-rail__item--active" : ""}`}
            >
              {label}
            </button>
          ) : (
            <span key={`${serverName}-${ep.name}-${absoluteIndex}-inline`} className="cp-episode-rail__item cp-episode-rail__item--disabled">
              {label}
            </span>
          );
        })}
      </div>

      {canUseLargeNavigator ? (
        <p className="mt-2 text-[11px] text-slate-500">
          Cửa sổ này ưu tiên đổi tập nhanh. Mở <span className="text-slate-300">Tất cả tập</span> để xem đủ server, chất lượng và danh sách mở rộng.
        </p>
      ) : shouldShowAllEpisodesEntry && (
        <p className="mt-2 text-[11px] text-slate-500">
          Hiển thị nhanh quanh tập hiện tại. Mở <span className="text-slate-300">Tất cả tập</span> để chọn đủ danh sách dài.
        </p>
      )}
    </div>
  );
}
