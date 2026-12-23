import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatEpisodeLabel } from "../../../services/text";
import { IconDownload } from "./PlayerIcons";
import "./AndroidPlayerPanel.css";

const PLAYBACK_RATE_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

interface AndroidPlayerActionsProps {
  nextEpisodeLabel: string;
  /** Bỏ trống khi app không điều khiển được video (nguồn embed). */
  playbackRate?: number;
  downloadBusy: boolean;
  canOpenDownload: boolean;
  canDownload: boolean;
  onNextEpisode?: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onOpenDownload: () => void;
  onDownload: () => void;
}

interface AndroidPlayerDetailsProps extends AndroidPlayerActionsProps {
  movieTitle: string;
  episodeName: string;
  detailHref: string;
  timeLabel: string;
  downloadMessage: string;
  children?: ReactNode;
}

function getDownloadLabel(canOpen: boolean, busy: boolean): string {
  if (canOpen) return busy ? "Đang mở" : "Mở file";
  return busy ? "Đang tải" : "Tải";
}

function AndroidPlayerActions(props: AndroidPlayerActionsProps) {
  const { nextEpisodeLabel, playbackRate, downloadBusy, canOpenDownload, canDownload } = props;
  return (
    <div className="cp-android-player-actions">
      {props.onNextEpisode && (
        <button
          type="button"
          onClick={props.onNextEpisode}
          className="cp-android-player-action cp-android-player-action--primary"
          aria-label={`Chuyển sang ${nextEpisodeLabel}`}
        >
          Tập sau
        </button>
      )}
      {playbackRate !== undefined && (
        <select
          value={playbackRate}
          onChange={(event) => props.onPlaybackRateChange(Number(event.target.value))}
          className="cp-android-player-action"
          aria-label="Tốc độ phát"
        >
          {PLAYBACK_RATE_OPTIONS.map((rate) => (
            <option key={rate} value={rate}>{rate}x</option>
          ))}
        </select>
      )}
      <button
        type="button"
        onClick={canOpenDownload ? props.onOpenDownload : props.onDownload}
        disabled={downloadBusy || !(canOpenDownload || canDownload)}
        className="cp-android-player-action"
        aria-label={canOpenDownload ? "Mở file đã tải" : "Tải tập hiện tại"}
      >
        <IconDownload className="cp-player-svg-icon cp-player-svg-icon--sm" />
        {getDownloadLabel(canOpenDownload, downloadBusy)}
      </button>
    </div>
  );
}

export function AndroidPlayerDetails({
  movieTitle,
  episodeName,
  detailHref,
  timeLabel,
  downloadMessage,
  children,
  ...actions
}: AndroidPlayerDetailsProps) {
  return (
    <section className="cp-android-player-panel" aria-label="Đang phát">
      <div className="cp-android-player-heading">
        <div className="min-w-0">
          <h1 className="cp-android-player-title">{movieTitle}</h1>
          <p className="cp-android-player-meta">
            {[formatEpisodeLabel(episodeName), timeLabel].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Link to={detailHref} className="cp-android-player-link" aria-label="Quay lại chi tiết phim">
          Chi tiết
        </Link>
      </div>
      <AndroidPlayerActions {...actions} />
      {downloadMessage && <p className="cp-android-player-meta" role="status">{downloadMessage}</p>}
      {children}
    </section>
  );
}
