import { useEffect, useRef, useState } from "react";
import { UI_CLASSNAMES } from "../../lib/ui-config";
import { loadYouTubePlayerApi } from "../../services/youtube-player";

interface MovieTrailerButtonProps {
  trailerUrl?: string;
  className?: string;
}

function getSafeHttpUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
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

export function MovieTrailerButton({ trailerUrl, className }: MovieTrailerButtonProps) {
  const safeTrailerUrl = getSafeHttpUrl(trailerUrl);
  const embedUrl = getYouTubeEmbedUrl(safeTrailerUrl || undefined);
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

  if (!safeTrailerUrl) return null;
  const openTrailer = () => embedUrl ? (setError(""), setOpen(true)) : window.open(safeTrailerUrl, "_blank", "noopener,noreferrer");
  return <>
    <button type="button" className={className || UI_CLASSNAMES.compactGhostButton} onClick={openTrailer}>Xem trailer</button>
    {open && embedUrl && (
      <div role="dialog" aria-modal="true" aria-label="Trailer" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
        <div className="w-full max-w-4xl overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl" onClick={(event) => event.stopPropagation()}>
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3"><p className="text-sm font-semibold">Trailer</p><button type="button" aria-label="Đóng trailer" className={UI_CLASSNAMES.compactGhostButton} onClick={() => setOpen(false)}>Đóng</button></div>
          <div className="aspect-video bg-black">{error ? <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-slate-300"><p>{error}</p><a href={safeTrailerUrl} target="_blank" rel="noreferrer" className={UI_CLASSNAMES.compactGhostButton}>Mở trên YouTube</a></div> : <iframe ref={iframeRef} title="Trailer" src={embedUrl} className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" onError={() => setError(getTrailerErrorMessage())} allowFullScreen />}</div>
        </div>
      </div>
    )}
  </>;
}
