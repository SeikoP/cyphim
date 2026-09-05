import { Link } from "react-router-dom";
import { decodeUnicode } from "../../services/text";
import { getContinueProgressPercent, getContinueResumeTime, isContinueCompleted } from "../../services/continue-progress";
import type { ContinueWatchingItem } from "../../services/library";
import { formatEpisodeLabel } from "../../services/text";
import { HistoryActionBar } from "./HistoryActionBar";
import { HistoryBatchControls } from "./HistoryBatchControls";
import { HistoryEpisodeCard } from "./HistoryEpisodeCard";
import { HistoryPoster } from "./HistoryPoster";
import { formatHistoryDate, formatHistoryProgressSource, formatHistoryTime } from "./history-format";

interface HistoryMovieGroup {
  movieSlug: string;
  movieName: string;
  posterUrl: string;
  latestUpdatedAt: number;
  latestEpisode: ContinueWatchingItem;
  items: ContinueWatchingItem[];
}

interface HistoryMovieGroupCardProps {
  group: HistoryMovieGroup;
  index: number;
  isAndroidCompact: boolean;
  isExpanded: boolean;
  visibleHistoryCount: number;
  batchSize: number;
  hasNewEpisode: boolean;
  latestKnownEpisode?: string;
  onToggleExpanded: () => void;
  onRemoveHistory: (item: ContinueWatchingItem) => void;
  onRemoveMovie: () => void;
  onShowMore: () => void;
  onCollapse: () => void;
}

export function HistoryMovieGroupCard({
  group,
  index,
  isAndroidCompact,
  isExpanded,
  visibleHistoryCount,
  batchSize,
  hasNewEpisode,
  latestKnownEpisode,
  onToggleExpanded,
  onRemoveHistory,
  onRemoveMovie,
  onShowMore,
  onCollapse,
}: HistoryMovieGroupCardProps) {
  const latestItem = group.latestEpisode;
  const latestProgress = getContinueProgressPercent(latestItem);
  const latestCompleted = isContinueCompleted(latestItem);
  const resumeTime = getContinueResumeTime(latestItem);
  const visibleHistoryItems = group.items.slice(0, visibleHistoryCount);
  const hiddenHistoryCount = Math.max(group.items.length - visibleHistoryItems.length, 0);
  const posterUrl = group.posterUrl;
  const progressLabel = latestProgress === null ? "--" : `${Math.floor(latestProgress)}%`;
  const durationLabel = latestItem.duration > 0 ? formatHistoryTime(latestItem.duration) : "--:--";

  return (
    <article
      className={`cp-history-movie-card cp-reveal ${isAndroidCompact ? "cp-history-movie-card--android" : ""}`}
      style={{ animationDelay: `${70 + index * 45}ms` }}
    >
      {isAndroidCompact && (
        <Link
          to={`/phim/${group.movieSlug}`}
          className="cp-history-movie-card__detail-link"
          aria-label={`Mở chi tiết phim ${decodeUnicode(group.movieName)}`}
        />
      )}
      <div className="cp-history-movie-card__body">
        <HistoryPoster
          src={posterUrl}
          title={decodeUnicode(group.movieName)}
          className="cp-history-movie-card__poster aspect-[2/3]"
        />

        <div className="cp-history-movie-card__main">
          <div className="cp-history-movie-card__top">
            <div className="min-w-0">
              <p className="cp-history-movie-card__title">{decodeUnicode(group.movieName)}</p>
              {!isAndroidCompact && (
                <p className="cp-history-movie-card__date">Cập nhật {formatHistoryDate(group.latestUpdatedAt)}</p>
              )}
            </div>
            {!isAndroidCompact && (
              <HistoryActionBar
                latestItem={latestItem}
                movieSlug={group.movieSlug}
                completed={latestCompleted}
                className="cp-history-movie-card__actions"
                onRemoveMovie={onRemoveMovie}
              />
            )}
          </div>

          {isAndroidCompact ? (
            <div className="cp-history-movie-card__android-summary">
              <p className="cp-history-movie-card__latest-episode">
                {formatEpisodeLabel(latestItem.episodeName)}
              </p>
              <div className="cp-history-movie-card__progress-head">
                <span>{latestCompleted ? "Hoàn thành" : `Dừng ở ${formatHistoryTime(resumeTime)}`}</span>
                <strong>{progressLabel}</strong>
                <span>{durationLabel}</span>
              </div>
              <div className="cp-history-progress-track h-1 w-full rounded-full">
                <div className="cp-history-progress-fill h-1 rounded-full" style={{ width: `${latestProgress ?? 0}%` }} />
              </div>
              <HistoryActionBar
                latestItem={latestItem}
                movieSlug={group.movieSlug}
                completed={latestCompleted}
                isAndroidCompact
                isExpanded={isExpanded}
                onToggleDetails={onToggleExpanded}
                onRemoveMovie={onRemoveMovie}
              />
            </div>
          ) : (
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-label={`${decodeUnicode(group.movieName)} - mở lịch sử tập đã xem`}
              onClick={onToggleExpanded}
              className="cp-history-movie-card__summary"
            >
              <div className="cp-history-movie-card__chips">
                <span className="cp-chip border-cinema-accentSoft/35 bg-cinema-accent/10 text-[var(--cp-text-strong)]">
                  {formatEpisodeLabel(latestItem.episodeName)}
                </span>
                {hasNewEpisode && latestKnownEpisode && (
                  <span className="cp-chip border-amber-400/35 bg-amber-500/10 text-amber-200">
                    Tập mới: {formatEpisodeLabel(latestKnownEpisode)}
                  </span>
                )}
                {latestItem.progressSource && (
                  <span className="cp-chip">{formatHistoryProgressSource(latestItem.progressSource)}</span>
                )}
              </div>

              <div className="cp-history-movie-card__progress-head">
                <span>{latestCompleted ? "Hoàn thành" : `Dừng ở ${formatHistoryTime(resumeTime)}`}</span>
                <strong>{progressLabel}</strong>
                <span>{durationLabel}</span>
              </div>
              <div className="cp-history-progress-track h-1 w-full rounded-full">
                <div className="cp-history-progress-fill h-1 rounded-full" style={{ width: `${latestProgress ?? 0}%` }} />
              </div>

              <div className="cp-history-movie-card__episode-strip">
                {group.items.slice(0, 4).map((item) => (
                  <span key={`${group.movieSlug}-${item.episodeName}`} className="cp-chip">
                    {formatEpisodeLabel(item.episodeName)}
                  </span>
                ))}
                {group.items.length > 4 && <span className="cp-chip">+{group.items.length - 4} tập</span>}
              </div>
            </button>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="cp-history-movie-card__episodes">
          <div className="cp-history-episode-panel">
            <div className="cp-history-episode-panel__head">
              <div>
                <p className="text-sm font-semibold text-white">Các tập đã xem</p>
                <p className="mt-1 text-xs text-slate-500">Sắp theo lần xem gần nhất.</p>
              </div>
              <span className="cp-history-episode-panel__count">
                {visibleHistoryItems.length}/{group.items.length} tập
              </span>
            </div>
            <div className="cp-history-episode-panel__scroller">
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {visibleHistoryItems.map((item) => {
                  const progress = getContinueProgressPercent(item);
                  const itemResumeTime = getContinueResumeTime(item);
                  const completed = isContinueCompleted(item);
                  const metadataLabel = [formatHistoryProgressSource(item.progressSource), item.qualityWatched, item.subtitleLangUsed]
                    .filter(Boolean)
                    .join(" • ");
                  return (
                    <HistoryEpisodeCard
                      key={`${group.movieSlug}-${item.episodeName}`}
                      item={item}
                      progress={progress}
                      dateLabel={formatHistoryDate(item.updatedAt)}
                      statusLabel={completed ? "Hoàn thành" : `${formatHistoryTime(itemResumeTime)} / ${item.duration > 0 ? formatHistoryTime(item.duration) : "--:--"}`}
                      metadataLabel={metadataLabel}
                      onRemove={onRemoveHistory}
                    />
                  );
                })}
              </div>
            </div>
            <HistoryBatchControls
              hiddenCount={hiddenHistoryCount}
              visibleCount={visibleHistoryItems.length}
              batchSize={batchSize}
              onShowMore={onShowMore}
              onCollapse={onCollapse}
            />
          </div>
        </div>
      )}
    </article>
  );
}
