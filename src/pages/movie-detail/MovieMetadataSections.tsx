import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { loadYouTubePlayerApi } from "../../services/youtube-player";
import type { MovieKeyword, MoviePerson } from "../../types/phimapi";

interface MovieMetadataSectionsProps {
  people: MoviePerson[];
  keywords: MovieKeyword[];
  actorFallback: string[];
  keywordFallback: string[];
  trailerUrl?: string;
  actorHref?: (name: string) => string;
  keywordHref?: (name: string) => string;
}

function safeHttpUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function getYouTubeEmbedUrl(value?: string | null): string | null {
  const safeUrl = safeHttpUrl(value ?? undefined);
  if (!safeUrl) return null;

  const url = new URL(safeUrl);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const videoId = host === "youtu.be"
    ? url.pathname.slice(1).split("/")[0]
    : (host === "youtube.com" || host === "youtube-nocookie.com")
      ? url.searchParams.get("v") || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
      : null;

  if (!videoId || !/^[A-Za-z0-9_-]{3,}$/.test(videoId)) return null;

  const params = new URLSearchParams({
    autoplay: "1",
    rel: "0",
    cc_load_policy: "1",
    cc_lang_pref: "vi",
    hl: "vi",
    enablejsapi: "1",
  });
  if (typeof window !== "undefined" && window.location.origin) {
    params.set("origin", window.location.origin);
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

function getTrailerErrorMessage(errorCode?: number): string {
  if (errorCode === 100) return "Trailer không còn khả dụng hoặc đã bị xóa.";
  if (errorCode === 101 || errorCode === 150) return "Trailer bị giới hạn khu vực hoặc không cho phép nhúng.";
  return "Trailer không thể phát trong ứng dụng.";
}

export function MovieMetadataSections({
  people,
  keywords,
  actorFallback,
  keywordFallback,
  trailerUrl,
  actorHref = (name) => `/dien-vien/${encodeURIComponent(name)}`,
  keywordHref = (name) => `/tu-khoa/${encodeURIComponent(name)}`,
}: MovieMetadataSectionsProps) {
  const trailer = safeHttpUrl(trailerUrl);
  const youtubeEmbedUrl = getYouTubeEmbedUrl(trailer);
  const [isTrailerOpen, setIsTrailerOpen] = useState(false);
  const [trailerError, setTrailerError] = useState("");
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const visiblePeople: MoviePerson[] = people.length > 0 ? people : actorFallback.map((name) => ({ name }));
  const visibleKeywords = (keywords.length > 0 ? keywords : keywordFallback.map((name) => ({ name, nameVn: name })))
    .filter((keyword) => !visiblePeople.some((person) => person.name === keyword.name));

  useEffect(() => {
    if (!isTrailerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsTrailerOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isTrailerOpen]);

  useEffect(() => {
    if (!isTrailerOpen || !youtubeEmbedUrl || !iframeRef.current) return;
    let disposed = false;
    let player: { destroy: () => void } | undefined;

    loadYouTubePlayerApi()
      .then((api) => {
        if (disposed || !iframeRef.current) return;
        player = new api.Player(iframeRef.current, {
          events: {
            onError: (event) => {
              if (!disposed) setTrailerError(getTrailerErrorMessage(event.data));
            },
          },
        });
      })
      .catch(() => {
        if (!disposed) setTrailerError(getTrailerErrorMessage());
      });

    return () => {
      disposed = true;
      player?.destroy();
    };
  }, [isTrailerOpen, youtubeEmbedUrl]);

  const openTrailer = () => {
    if (youtubeEmbedUrl) {
      setTrailerError("");
      setIsTrailerOpen(true);
      return;
    }
    if (trailer) window.open(trailer, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-4" data-testid="movie-metadata">
      {(visiblePeople.length > 0 || trailer) && (
        <div className="rounded-[1.3rem] border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] uppercase tracking-[0.22em] text-slate-500">Diễn viên nổi bật</p>
            {trailer && (
              <button
                type="button"
                className="cp-btn cp-btn-ghost min-h-9 min-w-0 px-3 py-1 text-[11px]"
                onClick={openTrailer}
              >
                Xem trailer
              </button>
            )}
          </div>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
            {visiblePeople.length === 0 && <span className="text-sm text-slate-400">Đang cập nhật</span>}
            {visiblePeople.slice(0, 8).map((person) => (
              <Link key={`${person.name}-${person.character || person.job || ""}`} to={actorHref(person.name)} className="cp-cast-avatar-item">
                {person.profileUrl ? (
                  <img src={person.profileUrl} alt={person.name} className="cp-cast-avatar object-cover" loading="lazy" />
                ) : (
                  <span className="cp-cast-avatar" aria-hidden="true">{person.name.slice(0, 1)}</span>
                )}
                <span className="cp-cast-avatar-name">{person.name}</span>
                {(person.character || person.job || person.department) && (
                  <span className="text-[10px] text-slate-500">{person.character || person.job || person.department}</span>
                )}
              </Link>
            ))}
          </div>
        </div>
      )}

      {visibleKeywords.length > 0 && (
        <div>
          <h2 className="mb-2 text-lg font-semibold text-white">Khám phá theo từ khóa</h2>
          <div className="flex flex-wrap gap-2">
            {visibleKeywords.slice(0, 12).map((keyword) => {
              const label = keyword.nameVn || keyword.name;
              return <Link key={`${keyword.name}-${keyword.nameVn}`} to={keywordHref(keyword.name)} className="cp-chip transition hover:border-cinema-accent/60 hover:text-white">{label}</Link>;
            })}
          </div>
        </div>
      )}

      {isTrailerOpen && youtubeEmbedUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Trailer"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setIsTrailerOpen(false)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
              <p className="text-sm font-semibold text-white">Trailer</p>
              <button
                type="button"
                aria-label="Đóng trailer"
                className="cp-btn cp-btn-ghost min-h-9 min-w-0 px-3 py-1 text-[11px]"
                onClick={() => setIsTrailerOpen(false)}
              >
                Đóng
              </button>
            </div>
            <div className="aspect-video bg-black">
              {trailerError ? (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <p className="text-sm text-slate-300">{trailerError}</p>
                  {trailer && (
                    <a href={trailer} target="_blank" rel="noreferrer" className="cp-btn cp-btn-ghost min-h-9 min-w-0 px-3 py-1 text-[11px]">
                      Mở trên YouTube
                    </a>
                  )}
                </div>
              ) : (
                <iframe
                  ref={iframeRef}
                  title="Trailer"
                  src={youtubeEmbedUrl}
                  className="h-full w-full"
                  allow="autoplay; encrypted-media; picture-in-picture"
                  referrerPolicy="strict-origin-when-cross-origin"
                  onError={() => setTrailerError(getTrailerErrorMessage())}
                  allowFullScreen
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
