import { useState } from "react";
import { Link } from "react-router-dom";
import { getContinueProgressPercent, getContinueRemainingLabel } from "../../services/continue-progress";
import { decodeUnicode } from "../../services/text";
import type { MovieDetail } from "../../types/movie";
import { MovieTrailerButton } from "./MovieTrailerButton";
import type { WatchTarget } from "./watch-target";
import "../../features/android-design-system/android-screen.css";

interface AndroidMovieDetailHeaderProps {
  movie: MovieDetail["movie"];
  title: string;
  originTitle: string;
  backdropUrl: string;
  episodeStatus: string;
  description: string;
  canCollapseDescription: boolean;
  watchTarget: WatchTarget | null;
  watchHref: string;
  favorite: boolean;
  onBack: () => void;
  onToggleFavorite: () => void;
  /** Bỏ trống khi thiết bị không tải được phim. */
  download?: { active: boolean; onToggle: () => void };
}

function DetailIcon({ path }: { path: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d={path} /></svg>;
}

function WatchAction({ target, href }: { target: WatchTarget | null; href: string }) {
  if (!target) return <p className="cp-android-screen-meta">Phim này chưa có nguồn phát.</p>;
  const item = target.progressItem;
  const progress = item ? getContinueProgressPercent(item) : null;
  return (
    <>
      <div className="cp-android-screen-actions">
        <Link to={href} className="cp-android-screen-action cp-android-screen-action--primary">{target.label}</Link>
      </div>
      {item && progress !== null && (
        <div className="cp-detail-android-progress">
          <span className="cp-android-screen-progress"><span style={{ width: `${progress}%` }} /></span>
          <span className="cp-android-screen-meta">{getContinueRemainingLabel(item)}</span>
        </div>
      )}
    </>
  );
}

function DetailActions({ movie, favorite, onToggleFavorite, download }: Pick<
  AndroidMovieDetailHeaderProps, "movie" | "favorite" | "onToggleFavorite" | "download"
>) {
  return (
    <div className="cp-detail-android-actions">
      <button type="button" aria-pressed={favorite} onClick={onToggleFavorite} className={`cp-detail-action${favorite ? " is-active" : ""}`}>
        <DetailIcon path="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.75L6 21V4.75Z" />
        {favorite ? "Đã lưu" : "Lưu phim"}
      </button>
      <MovieTrailerButton
        trailerUrl={movie.trailer_url}
        className="cp-detail-action"
        label={<><DetailIcon path="M4 5h16v14H4zM10 9l5 3-5 3z" />Trailer</>}
      />
      {download && (
        <button type="button" aria-pressed={download.active} onClick={download.onToggle} className="cp-detail-action">
          <DetailIcon path={download.active ? "M6 6l12 12M18 6 6 18" : "M12 3v12m-5-5 5 5 5-5M5 21h14"} />
          {download.active ? "Xong" : "Tải tập"}
        </button>
      )}
    </div>
  );
}

function Description({ text, collapsible }: { text: string; collapsible: boolean }) {
  const [expanded, setExpanded] = useState(false);
  if (!text) return null;
  return (
    <div>
      <p className={`text-sm leading-6 text-slate-300${collapsible && !expanded ? " line-clamp-3" : ""}`}>{text}</p>
      {collapsible && (
        <button type="button" onClick={() => setExpanded((value) => !value)} className="cp-android-screen-link" aria-expanded={expanded}>
          {expanded ? "Thu gọn" : "Xem thêm"}
        </button>
      )}
    </div>
  );
}

export function AndroidMovieDetailHeader(props: AndroidMovieDetailHeaderProps) {
  const { movie, title, originTitle, backdropUrl, episodeStatus, watchTarget, watchHref } = props;
  const rating = Number(movie.imdb?.vote_average);
  const meta = [movie.year, episodeStatus, decodeUnicode(movie.quality || ""), decodeUnicode(movie.lang || "")].filter(Boolean).join(" · ");
  return (
    <header>
      <div className="cp-detail-android-hero">
        {backdropUrl && <img src={backdropUrl} alt="" className="h-full w-full object-cover" />}
        <button type="button" onClick={props.onBack} className="cp-detail-android-back" aria-label="Quay lại">
          <DetailIcon path="m15 5-7 7 7 7" />
        </button>
      </div>
      <div className="cp-android-screen-section cp-detail-android-info">
        <div>
          <h1 className="cp-detail-android-title">{title}</h1>
          {originTitle && originTitle !== title && <p className="cp-android-screen-meta truncate">{originTitle}</p>}
          <p className="cp-android-screen-meta">
            {rating > 0 && <span className="cp-detail-android-rating">IMDb {rating.toFixed(1)}</span>}
            {meta}
          </p>
        </div>
        <WatchAction target={watchTarget} href={watchHref} />
        <DetailActions {...props} />
        <Description key={movie.slug} text={props.description} collapsible={props.canCollapseDescription} />
        {(movie.category || []).length > 0 && (
          <div className="cp-android-screen-ranges" aria-label="Thể loại" role="group">
            {(movie.category || []).map((category) => (
              <Link key={category.slug} to={`/the-loai/${encodeURIComponent(category.slug)}`} className="cp-android-screen-range inline-flex items-center">
                {decodeUnicode(category.name)}
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
