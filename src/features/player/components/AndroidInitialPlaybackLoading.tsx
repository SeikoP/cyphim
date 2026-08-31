import { useEffect, useState } from "react";
import type { RefObject } from "react";
import "./AndroidInitialPlaybackLoading.css";

interface AndroidInitialPlaybackLoadingProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  posterUrl: string;
  movieTitle: string;
  episodeName: string;
  isPlaybackStarted?: boolean;
}

export function AndroidInitialPlaybackLoading({
  videoRef,
  posterUrl,
  movieTitle,
  episodeName,
  isPlaybackStarted,
}: AndroidInitialPlaybackLoadingProps) {
  const [hasStartedPlayback, setHasStartedPlayback] = useState(() => Boolean(isPlaybackStarted));

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const markPlaybackStarted = () => setHasStartedPlayback(true);
    video.addEventListener("playing", markPlaybackStarted);
    if (isPlaybackStarted) {
      markPlaybackStarted();
    } else if (isPlaybackStarted === undefined && !video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      markPlaybackStarted();
    }
    return () => video.removeEventListener("playing", markPlaybackStarted);
  }, [isPlaybackStarted, videoRef]);

  if (hasStartedPlayback) return null;

  return (
    <div
      className="cp-android-initial-loading"
      role="status"
      aria-label={`Đang chuẩn bị phát ${movieTitle}`}
      aria-live="polite"
    >
      {posterUrl && (
        <img
          className="cp-android-initial-loading__poster"
          src={posterUrl}
          alt=""
          aria-hidden="true"
        />
      )}
      <div className="cp-android-initial-loading__shade" aria-hidden="true" />
      <div className="cp-android-initial-loading__content">
        <span className="cp-android-initial-loading__brand">CyPhim</span>
        <span className="cp-android-initial-loading__spinner" aria-hidden="true" />
        <span className="cp-android-initial-loading__message">Đang chuẩn bị phát…</span>
        <span className="cp-android-initial-loading__episode">{episodeName}</span>
      </div>
    </div>
  );
}
