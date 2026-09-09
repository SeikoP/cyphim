import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconPlay } from "../../features/player/components/PlayerIcons";
import { UI_CLASSNAMES } from "../../lib/ui-config";
import { loadYouTubePlayerApi } from "../../services/youtube-player";

interface MovieTrailerButtonProps {
  trailerUrl?: string;
  className?: string;
  inline?: boolean;
}

function getYouTubeEmbedUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const videoId = host === "youtu.be"
      ? url.pathname.slice(1).split("/")[0]
      : (host === "youtube.com" || host === "youtube-nocookie.com")
        ? url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
        : null;
    if (!videoId || !/^[A-Za-z0-9_-]{3,}$/.test(videoId)) return null;
    const params = new URLSearchParams({ autoplay: "1", rel: "0", cc_load_policy: "1", cc_lang_pref: "vi", hl: "vi", enablejsapi: "1" });
    if (typeof window !== "undefined" && window.location.origin) params.set("origin", window.location.origin);
    return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
  } catch {
    return null;
  }
}

function getTrailerErrorMessage(errorCode?: number): string {
  if (errorCode === 100) return "Trailer không còn khả dụng hoặc đã bị xóa.";
  if (errorCode === 101 || errorCode === 150) return "Trailer bị giới hạn khu vực hoặc không cho phép nhúng.";
  return "Trailer không thể phát trong ứng dụng.";
}

export function MovieTrailerButton({ trailerUrl, className, inline = false }: MovieTrailerButtonProps) {
  const embedUrl = getYouTubeEmbedUrl(trailerUrl);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  useEffect(() => {
    if (!open || !embedUrl || !iframeRef.current) return;
    let disposed = false;
    let player: { destroy: () => void } | undefined;
    loadYouTubePlayerApi().then((api) => {
      if (disposed || !iframeRef.current) return;
      player = new api.Player(iframeRef.current, { events: { onError: (event) => !disposed && setError(getTrailerErrorMessage(event.data)) } });
    }).catch(() => !disposed && setError(getTrailerErrorMessage()));
    return () => { disposed = true; player?.destroy(); };
  }, [embedUrl, open]);

  if (!embedUrl) return null;
  const openTrailer = () => { setError(""); setOpen(true); };
  const player = <>
    <button type="button" aria-label="Đóng trailer" className="cp-trailer-player__close" onClick={() => setOpen(false)}>×</button>
    <div className="cp-trailer-player__video" onClick={(event) => event.stopPropagation()}>
      {error ? <p className="px-6 text-center text-sm text-slate-300">{error}</p> : <iframe ref={iframeRef} title="Trailer" src={embedUrl} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" onError={() => setError(getTrailerErrorMessage())} allowFullScreen />}
    </div>
  </>;
  return <>
    <button type="button" aria-label="Xem trailer" className={className || UI_CLASSNAMES.compactGhostButton} onClick={openTrailer}>
      {inline ? <IconPlay className="cp-player-svg-icon cp-player-svg-icon--fill cp-player-svg-icon--xl" /> : "Xem trailer"}
    </button>
    {open && inline && <div role="region" aria-label="Trailer" className="cp-trailer-inline">{player}</div>}
    {open && !inline && createPortal(<div role="dialog" aria-modal="true" aria-label="Trailer" className="cp-trailer-player" onClick={() => setOpen(false)}>{player}</div>, document.body)}
  </>;
}
