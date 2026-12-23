import { useEffect, useState, type RefObject } from "react";

export const DEFAULT_PLAYBACK_RATE = 1;

/** Giữ tốc độ phát khi đổi tập hoặc đổi nguồn trong cùng phiên xem. */
export function usePlaybackRate(videoRef: RefObject<HTMLVideoElement | null>, sourceKey: string) {
  const [playbackRate, setPlaybackRate] = useState(DEFAULT_PLAYBACK_RATE);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    // Trình duyệt đặt playbackRate về defaultPlaybackRate mỗi lần nạp nguồn mới.
    video.defaultPlaybackRate = playbackRate;
    video.playbackRate = playbackRate;
  }, [playbackRate, sourceKey, videoRef]);

  return { playbackRate, setPlaybackRate };
}
