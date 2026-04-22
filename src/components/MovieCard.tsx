import { Link } from "react-router-dom";
import { decodeUnicode, getPosterUrl } from "../services/api";
import type { Movie } from "../types/movie";

interface MovieCardProps {
  movie: Movie;
}

export function MovieCard({ movie }: MovieCardProps) {
  const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || "Không rõ tên");
  const poster = getPosterUrl(movie);
  const episode = movie.current_episode || movie.episode_current || "Đang cập nhật";
  const quality = decodeUnicode(movie.quality || "N/A");
  const language = decodeUnicode(movie.lang || (movie as Movie & { language?: string }).language || "N/A");
  const year = movie.year ? String(movie.year) : "N/A";

  return (
    <Link
      to={`/phim/${movie.slug}`}
      className="group cp-panel overflow-hidden transition hover:-translate-y-0.5 hover:border-white/25"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#0f1420]">
        {poster ? (
          <img src={poster} alt={title} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.06]" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">Không có poster</div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 to-transparent" />
      </div>
      <div className="space-y-1 p-3.5">
        <h3 className="line-clamp-2 text-sm font-semibold text-white">{title}</h3>
        <p className="line-clamp-1 text-xs text-slate-300">Tập mới: {decodeUnicode(episode)}</p>
        <div className="flex flex-wrap gap-1 pt-1">
          <span className="cp-chip">{year}</span>
          <span className="cp-chip">{quality}</span>
          <span className="cp-chip">{language}</span>
        </div>
      </div>
    </Link>
  );
}
