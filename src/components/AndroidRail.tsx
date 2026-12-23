import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import "../features/android-design-system/android-screen.css";

const SKELETON_TILES = [0, 1, 2, 3];

interface AndroidRailProps {
  title: string;
  linkTo?: string;
  linkLabel?: string;
  loading?: boolean;
  /** Thông báo thay cho hàng poster khi trống hoặc lỗi. */
  message?: string;
  controls?: ReactNode;
  children?: ReactNode;
}

export function AndroidRail({ title, linkTo, linkLabel = "Tất cả", loading, message, controls, children }: AndroidRailProps) {
  return (
    <section className="cp-android-screen-section" aria-label={title} aria-busy={loading || undefined}>
      <div className="cp-android-screen-heading">
        <h2 className="cp-android-screen-heading-text">{title}</h2>
        {linkTo && (
          <Link to={linkTo} className="cp-android-screen-link" aria-label={`${linkLabel}: ${title}`}>{linkLabel}</Link>
        )}
      </div>
      {controls}
      {loading ? (
        <div className="cp-android-rail" aria-hidden="true">
          {SKELETON_TILES.map((tile) => (
            <div key={tile} className="cp-android-tile"><div className="cp-android-tile__media animate-pulse" /></div>
          ))}
        </div>
      ) : message ? (
        <p className="cp-android-screen-meta">{message}</p>
      ) : (
        <div className="cp-android-rail">{children}</div>
      )}
    </section>
  );
}

interface AndroidPosterTileProps {
  title: string;
  imageUrl: string;
  meta?: string;
  progress?: number | null;
  busy?: boolean;
  /** Dùng `to` khi biết sẵn đường dẫn, `onSelect` khi phải tra phim trước. */
  to?: string;
  onSelect?: () => void;
}

export function AndroidPosterTile({ title, imageUrl, meta, progress, busy, to, onSelect }: AndroidPosterTileProps) {
  const content = (
    <>
      <span className="cp-android-tile__media">
        <span aria-hidden="true">CyPhim</span>
        {imageUrl && <img src={imageUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />}
        {typeof progress === "number" && (
          <span className="cp-android-screen-progress"><span style={{ width: `${progress}%` }} /></span>
        )}
      </span>
      <span className="cp-android-tile__title">{title}</span>
      {meta && <span className="cp-android-tile__meta">{meta}</span>}
    </>
  );
  if (to) return <Link to={to} className="cp-android-tile">{content}</Link>;
  return (
    <button type="button" onClick={onSelect} disabled={busy} aria-busy={busy || undefined} className="cp-android-tile">
      {content}
    </button>
  );
}
