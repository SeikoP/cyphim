import { useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AndroidPosterTile, AndroidRail } from "../../components/AndroidRail";
import { useSettings } from "../../contexts/SettingsContext";
import { APP_TONE_OPTIONS, QUALITY_OPTIONS } from "../../lib/settings-options";
import { getContinueProgressPercent, getContinueRemainingLabel } from "../../services/continue-progress";
import type { ContinueWatchingItem } from "../../services/library";
import { getPosterUrl } from "../../services/poster";
import { decodeUnicode, formatEpisodeLabel } from "../../services/text";
import type { AppTone, Movie, VideoQuality } from "../../types/movie";
import { buildResumePlayerLink } from "../player-route";
import "../../features/android-design-system/android-screen.css";

const RECENT_LIMIT = 3;

interface AccountHubCompactProfileProps {
  isLoggedIn: boolean;
  isAdminUser: boolean;
  accountIdentity: string;
  accountInitial: string;
  syncLabel: string;
  syncing: boolean;
  syncMessage: string;
  favorites: Movie[];
  downloadCount: number;
  continueItems: ContinueWatchingItem[];
  onManualSync: () => void;
  onSignOut: () => void;
}

/** Mỗi phim một dòng, lấy tập xem gần nhất kể cả khi đã xem xong. */
function getRecentByMovie(items: ContinueWatchingItem[]): ContinueWatchingItem[] {
  const seen = new Set<string>();
  return [...items]
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .filter((item) => !seen.has(item.movieSlug) && Boolean(seen.add(item.movieSlug)));
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="cp-android-screen-section" aria-label={title}>
      <div className="cp-android-screen-heading">
        <h2 className="cp-android-screen-heading-text">{title}</h2>
        {action}
      </div>
      <div>{children}</div>
    </section>
  );
}

function LinkRow({ to, label, value }: { to: string; label: string; value?: string | number }) {
  return (
    <Link to={to} className="cp-android-row">
      <span className="cp-android-row__copy"><span>{label}</span></span>
      {value !== undefined && <span className="cp-android-row__value">{value}</span>}
      <span aria-hidden="true" className="cp-android-row__value">›</span>
    </Link>
  );
}

function RecentRow({ item }: { item: ContinueWatchingItem }) {
  const poster = item.posterUrl || item.thumbUrl || "";
  const progress = getContinueProgressPercent(item);
  return (
    <Link to={buildResumePlayerLink(item)} className="cp-android-row">
      {poster ? <img src={poster} alt="" loading="lazy" className="cp-android-row__poster" /> : <span className="cp-android-row__poster" />}
      <span className="cp-android-row__copy gap-1">
        <span className="font-semibold">{decodeUnicode(item.movieName)}</span>
        <span className="cp-android-screen-meta">
          {[formatEpisodeLabel(item.episodeName), getContinueRemainingLabel(item)].filter(Boolean).join(" · ")}
        </span>
        {progress !== null && <span className="cp-android-screen-progress"><span style={{ width: `${progress}%` }} /></span>}
      </span>
    </Link>
  );
}

function SettingsRows({ isAdminUser }: { isAdminUser: boolean }) {
  const { settings, updateAutoplay, updateQuality, updateAppTone } = useSettings();
  return (
    <Section title="Cài đặt">
      <button
        type="button"
        role="switch"
        aria-checked={settings.autoplay}
        onClick={() => void updateAutoplay(!settings.autoplay)}
        className="cp-android-row"
      >
        <span className="cp-android-row__copy"><span>Tự chuyển tập</span></span>
        <span aria-hidden="true" className="cp-android-switch" />
      </button>
      <label className="cp-android-row">
        <span className="cp-android-row__copy"><span>Chất lượng video</span></span>
        <select
          value={settings.quality}
          onChange={(event) => void updateQuality(event.target.value as VideoQuality)}
          className="cp-android-row__value"
        >
          {QUALITY_OPTIONS.map((quality) => (
            <option key={quality} value={quality}>{quality === "auto" ? "Tự động" : quality}</option>
          ))}
        </select>
      </label>
      <label className="cp-android-row">
        <span className="cp-android-row__copy"><span>Màu giao diện</span></span>
        <select
          value={settings.app_tone}
          onChange={(event) => void updateAppTone(event.target.value as AppTone)}
          className="cp-android-row__value"
        >
          {APP_TONE_OPTIONS.map((tone) => <option key={tone.value} value={tone.value}>{tone.label}</option>)}
        </select>
      </label>
      <LinkRow to="/cai-dat" label="Tất cả cài đặt" />
      {isAdminUser && <LinkRow to="/admin" label="Quản trị" />}
    </Section>
  );
}

export default function AccountHubCompactProfile(props: AccountHubCompactProfileProps) {
  const { isLoggedIn, continueItems, syncing, syncMessage } = props;
  const recentItems = useMemo(() => getRecentByMovie(continueItems), [continueItems]);

  return (
    <div className="cp-android-screen cp-reveal">
      <section className="cp-android-screen-section" aria-label="Tài khoản">
        <h1 className="cp-android-screen-title">Hồ sơ</h1>
        <div className="cp-android-row">
          <span aria-hidden="true" className="cp-android-row__avatar">{props.accountInitial}</span>
          <span className="cp-android-row__copy">
            <span className="font-semibold">{props.accountIdentity}</span>
            <span className="cp-android-screen-meta">{props.syncLabel}</span>
          </span>
          {isLoggedIn ? (
            <button type="button" onClick={props.onManualSync} disabled={syncing} className="cp-android-screen-link">
              {syncing ? "Đang đồng bộ" : "Đồng bộ"}
            </button>
          ) : (
            <Link to="/auth" className="cp-android-screen-action cp-android-screen-action--primary cp-android-row__action">Đăng nhập</Link>
          )}
        </div>
        {syncMessage && <p className="cp-android-screen-meta" role="status">{syncMessage}</p>}
      </section>

      {recentItems.length > 0 && (
        <Section
          title="Xem gần đây"
          action={<Link to="/lich-su" className="cp-android-screen-link" aria-label="Tất cả: Xem gần đây">Tất cả</Link>}
        >
          {recentItems.slice(0, RECENT_LIMIT).map((item) => <RecentRow key={item.movieSlug} item={item} />)}
        </Section>
      )}

      {props.favorites.length > 0 && (
        <AndroidRail title="Phim đã lưu">
          {props.favorites.map((movie) => (
            <AndroidPosterTile
              key={movie.slug}
              to={`/phim/${encodeURIComponent(movie.slug)}`}
              title={decodeUnicode(movie.name || movie.origin_name || movie.slug)}
              imageUrl={getPosterUrl(movie)}
              meta={formatEpisodeLabel(movie.current_episode || movie.episode_current || "") || String(movie.year || "")}
            />
          ))}
        </AndroidRail>
      )}

      <Section title="Thư viện">
        {isLoggedIn && <LinkRow to="/danh-sach-xem" label="Danh sách xem" />}
        <LinkRow to="/tai-xuong" label="Tải xuống" value={props.downloadCount} />
        <LinkRow to="/lich-su" label="Lịch sử xem" value={recentItems.length} />
        <LinkRow to="/xep-hang" label="Bảng xếp hạng" />
      </Section>

      <SettingsRows isAdminUser={props.isAdminUser} />

      {isLoggedIn && (
        <div className="cp-android-screen-section">
          <button type="button" onClick={props.onSignOut} className="cp-android-screen-action">Đăng xuất</button>
        </div>
      )}
    </div>
  );
}
