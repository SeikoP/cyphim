import { formatEpisodeLabel } from "../../../services/text";
import type { EpisodeItem } from "../../../types/movie";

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
  return (
    <div className="cp-detail-section cp-reveal p-4" style={{ animationDelay: "50ms" }}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="cp-eyebrow">Chọn Tập</p>
          <p className="mt-1 text-xs text-slate-400">
            {serverName}
            {currentEpisodeIndex >= 0 ? ` · Tập hiện tại ${currentEpisodeIndex + 1}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-500">{totalEpisodes} tập</span>
          {shouldShowAllEpisodesEntry && (
            <button type="button" onClick={onOpenAllEpisodes} className="cp-btn cp-btn-ghost px-3 py-1 text-[11px]">
              Tất cả tập
            </button>
          )}
        </div>
      </div>
      <div className="cp-episode-rail cp-episode-rail--static mt-3" role="list" aria-label="Danh sách tập chọn nhanh">
        {episodes.map((ep, index) => {
          const active = (ep.slug && ep.slug === currentEpisodeSlug) || ep.name === currentEpisodeName;
          const canPlay = ep.link_embed || ep.link_m3u8;
          const label = formatEpisodeLabel(ep.name || `Tập ${index + 1}`);
          return canPlay ? (
            <button
              key={`${serverName}-${ep.name}-${index}-inline`}
              type="button"
              onClick={() => onJumpToEpisode(ep, serverName)}
              aria-label={`Phát ${label}`}
              className={`cp-episode-rail__item ${active ? "cp-episode-rail__item--active" : ""}`}
            >
              {label}
            </button>
          ) : (
            <span key={`${serverName}-${ep.name}-${index}-inline`} className="cp-episode-rail__item cp-episode-rail__item--disabled">
              {label}
            </span>
          );
        })}
      </div>
      {shouldShowAllEpisodesEntry && (
        <p className="mt-2 text-[11px] text-slate-500">
          Hiển thị nhanh quanh tập hiện tại. Mở <span className="text-slate-300">Tất cả tập</span> để chọn đủ danh sách dài.
        </p>
      )}
    </div>
  );
}
