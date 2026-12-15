import { useEffect, useRef } from "react";

const EMBED_TRACK_DWELL_MS = 4000;

interface EmbedWatchTrackerOptions {
  enabled: boolean;
  // movieSlug + episodeKey: đổi tập thì phải ghi nhận lại đúng tập mới.
  identityKey: string;
  onTrack: () => void;
}

// Player nhúng (iframe) không báo thời gian xem, nên chỉ ghi nhận "đã mở tập này" vào lịch sử.
// Vị trí xem lại do chính player nhúng tự nhớ.
export function useEmbedWatchTracker({ enabled, identityKey, onTrack }: EmbedWatchTrackerOptions): void {
  const onTrackRef = useRef(onTrack);
  useEffect(() => {
    onTrackRef.current = onTrack;
  }, [onTrack]);

  useEffect(() => {
    if (!enabled || !identityKey) return;
    const timer = window.setTimeout(() => onTrackRef.current(), EMBED_TRACK_DWELL_MS);
    return () => window.clearTimeout(timer);
  }, [enabled, identityKey]);
}
