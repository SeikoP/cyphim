import {
  getTmdbPosterUrl,
  getTmdbTitle,
  type TmdbMovie,
} from "../../services/tmdb-ranking";
import { normalizeDescription } from "../../services/text";
import "./android-ranking.css";

interface AndroidRankingListProps {
  movies: TmdbMovie[];
  translatedOverviews?: Record<number, string>;
  onSelect: (movie: TmdbMovie) => void;
  getImageUrl?: (movie: TmdbMovie) => string;
}

const numberFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

function getOriginalTitle(movie: TmdbMovie, title: string) {
  const originalTitle = movie.original_title || movie.original_name || "";
  return originalTitle !== title ? originalTitle : "";
}

function AndroidRankingCard({ movie, index, overview, imageUrl, onSelect }: {
  movie: TmdbMovie;
  index: number;
  overview: string;
  imageUrl: string;
  onSelect: (movie: TmdbMovie) => void;
}) {
  const title = getTmdbTitle(movie);
  const originalTitle = getOriginalTitle(movie, title);
  const releaseYear = (movie.release_date || movie.first_air_date || "").slice(0, 4);

  return (
    <button
      type="button"
      onClick={() => onSelect(movie)}
      className={`cp-android-ranking-card cp-reveal ${index < 3 ? "is-top" : ""}`}
      style={{ animationDelay: `${60 + Math.min(index, 8) * 30}ms` }}
      aria-label={`Mở phim hạng ${index + 1}: ${title}`}
    >
      <span className="cp-android-ranking-card__rank">#{String(index + 1).padStart(2, "0")}</span>
      <div className="cp-android-ranking-card__poster">
        {imageUrl ? <img src={imageUrl} alt={title} loading="lazy" /> : <span className="material-symbols-outlined" aria-hidden="true">movie</span>}
      </div>
      <div className="cp-android-ranking-card__body">
        <div className="cp-android-ranking-card__heading">
          <div><h2>{title}</h2>{originalTitle && <p>{originalTitle}</p>}</div>
          <span className="cp-android-ranking-card__score"><span className="material-symbols-outlined" aria-hidden="true">star</span>{(movie.vote_average ?? 0).toFixed(1)}</span>
        </div>
        <div className="cp-android-ranking-card__meta">
          <span>{movie.media_type === "movie" ? "Phim lẻ" : "Series"}</span>
          {releaseYear && <span>{releaseYear}</span>}
          <span>{numberFormatter.format(movie.vote_count ?? 0)} lượt đánh giá</span>
          <span>Độ phổ biến {numberFormatter.format(movie.popularity ?? 0)}</span>
        </div>
        {overview && <p className="cp-android-ranking-card__overview">{overview}</p>}
        <span className="cp-android-ranking-card__action">Xem thông tin<span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></span>
      </div>
    </button>
  );
}

export function AndroidRankingList({ movies, translatedOverviews = {}, onSelect, getImageUrl }: AndroidRankingListProps) {
  return <section className="cp-android-ranking" aria-label="Danh sách xếp hạng"><div className="cp-android-ranking__grid">
    {movies.map((movie, index) => <AndroidRankingCard
      key={`${movie.media_type}-${movie.id}`}
      movie={movie}
      index={index}
      overview={translatedOverviews[movie.id] || (movie.overview?.trim() ? normalizeDescription(movie.overview) : "")}
      imageUrl={getImageUrl?.(movie) || (movie.poster_path ? getTmdbPosterUrl(movie.poster_path, "w300") : "")}
      onSelect={onSelect}
    />)}
  </div></section>;
}
