import { Link } from "react-router-dom";
import { getContinueProgressPercent, getContinueRemainingLabel } from "../../services/continue-progress";
import type { ContinueWatchingItem } from "../../services/library";
import { formatEpisodeLabel } from "../../services/text";
import "./AndroidHome.css";

interface AndroidHomeHeroProps {
  item: ContinueWatchingItem;
  posterUrl: string;
  playHref: string;
}

/** Phim đang dở: chạm bất kỳ đâu trên ảnh là xem tiếp. */
export function AndroidHomeHero({ item, posterUrl, playHref }: AndroidHomeHeroProps) {
  const image = item.thumbUrl || posterUrl;
  const progress = getContinueProgressPercent(item);
  const meta = [formatEpisodeLabel(item.episodeName), getContinueRemainingLabel(item)].filter(Boolean).join(" · ");
  return (
    <Link to={playHref} className="cp-android-home-hero" aria-label={`Xem tiếp ${item.movieName}, ${meta}`}>
      {image && <img src={image} alt="" className="cp-android-home-hero__image" />}
      <span className="cp-android-home-hero__body">
        <span className="cp-android-screen-title">{item.movieName}</span>
        <span className="cp-android-screen-meta">{meta}</span>
        {progress !== null && <span className="cp-android-screen-progress"><span style={{ width: `${progress}%` }} /></span>}
        <span className="cp-android-screen-action cp-android-screen-action--primary">Xem tiếp</span>
      </span>
    </Link>
  );
}

export function AndroidHomeWelcome({ browseHref }: { browseHref: string }) {
  return (
    <section className="cp-android-screen-section" aria-label="Bắt đầu">
      <h2 className="cp-android-screen-title">Tối nay xem gì?</h2>
      <p className="cp-android-screen-meta">Phim bạn đang xem dở sẽ hiện ở đây để mở lại bằng một chạm.</p>
      <div className="cp-android-screen-actions">
        <Link to={browseHref} className="cp-android-screen-action cp-android-screen-action--primary">Khám phá phim</Link>
      </div>
    </section>
  );
}
