import { useState } from "react";

interface HistoryPosterProps {
  src: string;
  title: string;
  className?: string;
}

export function HistoryPoster({ src, title, className = "" }: HistoryPosterProps) {
  const [failed, setFailed] = useState(false);
  const shouldShowImage = Boolean(src && !failed);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-slate-800 via-slate-900 to-black shadow-[0_18px_42px_rgba(0,0,0,0.28)] ${className}`}
    >
      {shouldShowImage ? (
        <img
          src={src}
          alt={title}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="absolute inset-0 flex items-end bg-[radial-gradient(circle_at_35%_20%,rgba(248,180,86,0.28),transparent_38%),linear-gradient(145deg,rgba(30,41,59,0.9),rgba(2,6,23,0.98))] p-3">
          <p className="line-clamp-3 text-xs font-semibold leading-snug text-white/85">{title}</p>
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 to-transparent" />
    </div>
  );
}
