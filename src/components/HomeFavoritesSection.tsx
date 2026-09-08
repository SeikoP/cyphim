import { Link } from "react-router-dom";
import { decodeUnicode } from "../services/text";
import { getPosterUrl } from "../services/poster";
import { formatEpisodeLabel } from "../services/text";
import type { Movie } from "../types/movie";

interface HomeFavoritesSectionProps {
  favorites: Movie[];
  defaultCatalogHref: string;
  getMovieDisplayYear: (movie: Movie) => string;
  onRemoveFavorite: (movie: Movie) => void;
}

function getMovieTitle(movie: Movie): string {
  return decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
}

function getFavoriteMeta(movie: Movie, getMovieDisplayYear: (movie: Movie) => string): string {
  const episode = movie.current_episode || movie.episode_current;
  return [
    getMovieDisplayYear(movie),
    movie.quality ? decodeUnicode(movie.quality) : "",
    episode ? formatEpisodeLabel(episode) : "",
  ].filter(Boolean).join(" • ");
}

function HomeFavoriteCard({
  movie,
  getMovieDisplayYear,
  onRemoveFavorite,
}: Pick<HomeFavoritesSectionProps, "getMovieDisplayYear" | "onRemoveFavorite"> & { movie: Movie }) {
  const title = getMovieTitle(movie);
  const meta = getFavoriteMeta(movie, getMovieDisplayYear);

  return (
    <article role="listitem" className="cp-home-favorite-rail-card">
      <Link to={`/phim/${movie.slug}`} className="cp-home-favorite-rail-card__link">
        <span className="cp-glow-card cp-home-favorite-rail-card__poster">
          <img src={getPosterUrl(movie)} alt={title} loading="lazy" />
          <div aria-hidden="true" className="cp-glow-blob cp-glow-blob--tr" />
          <div aria-hidden="true" className="cp-glow-blob cp-glow-blob--bl" />
        </span>
        <span className="cp-home-favorite-rail-card__copy">
          <strong>{title}</strong>
          <span>{meta}</span>
        </span>
      </Link>
      <button
        type="button"
        className="cp-home-favorite-rail-card__remove"
        onClick={() => onRemoveFavorite(movie)}
        aria-label={`Bỏ lưu ${title}`}
      >
        Bỏ lưu
      </button>
    </article>
  );
}

export function HomeFavoritesSection({
  favorites,
  defaultCatalogHref,
  getMovieDisplayYear,
  onRemoveFavorite,
}: HomeFavoritesSectionProps) {
  return (
    <section className="cp-reveal" style={{ animationDelay: "100ms" }}>
      <div className="cp-section-header cp-home-favorites-header">
        <div>
          <p className="cp-eyebrow">Thư viện cá nhân</p>
          <h2 className="cp-title-section mt-1">Yêu thích</h2>
        </div>
        <Link to="/danh-sach-xem" className="cp-section-link">Danh sách xem →</Link>
      </div>
      {favorites.length === 0 ? (
        <div className="cp-panel py-14 text-center">
          <p className="text-sm text-slate-500">Bạn chưa có phim yêu thích nào.</p>
          <Link to={defaultCatalogHref} className="cp-btn cp-btn-primary mt-5 inline-flex text-xs">
            Khám phá phim ngay
          </Link>
        </div>
      ) : (
        <div role="list" aria-label="Phim yêu thích" className="cp-home-favorite-rail">
          {favorites.map((movie) => (
            <HomeFavoriteCard
              key={movie.slug}
              movie={movie}
              getMovieDisplayYear={getMovieDisplayYear}
              onRemoveFavorite={onRemoveFavorite}
            />
          ))}
        </div>
      )}
    </section>
  );
}
