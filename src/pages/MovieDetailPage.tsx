import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { decodeUnicode, getMovieDetail, getPosterUrl } from "../services/api";
import { isFavorite, toggleFavorite } from "../services/library";
import type { EpisodeItem, MovieDetail } from "../types/movie";

export function MovieDetailPage() {
  const { slug = "" } = useParams();
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [favorite, setFavorite] = useState(false);

  useEffect(() => {
    if (!slug) return;

    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const payload = await getMovieDetail(slug);
        if (!cancelled) {
          setDetail(payload);
          setFavorite(isFavorite(payload.movie.slug));
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không thể tải chi tiết phim");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const servers = useMemo(() => {
    if (!detail) return [] as Array<{ name: string; items: EpisodeItem[] }>;

    return detail.episodes
      .map((server, index) => {
        const items = Array.isArray(server.items)
          ? server.items
          : Array.isArray(server.server_data)
            ? server.server_data
            : [];
        return {
          name: decodeUnicode(server.server_name || `Server ${index + 1}`),
          items
        };
      })
      .filter((server) => server.items.length > 0);
  }, [detail]);

  if (loading) {
    return (
      <section className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6 sm:px-8">
        <LoadingSkeleton rows={5} />
        <LoadingSkeleton rows={4} />
      </section>
    );
  }
  if (error) return <p className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8"><span className="cp-error inline-block">{error}</span></p>;
  if (!detail) {
    return <p className="mx-auto w-full max-w-6xl px-4 py-6 text-sm text-slate-300 sm:px-8">Không có dữ liệu phim.</p>;
  }

  const movie = detail.movie;
  const poster = getPosterUrl(movie);
  const directors = Array.isArray(movie.director) ? movie.director : movie.director ? [movie.director] : [];

  const onToggleFavorite = () => {
    const next = toggleFavorite(movie);
    setFavorite(next);
  };

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      <div className="cp-panel grid gap-6 p-4 sm:grid-cols-[220px_1fr] sm:p-6">
        <div className="overflow-hidden rounded-xl bg-slate-900">
          {poster ? <img src={poster} alt={movie.name} className="h-full w-full object-cover" /> : <div className="p-4 text-sm text-slate-500">Không có poster</div>}
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-white">{decodeUnicode(movie.name || movie.origin_name || movie.original_name || slug)}</h1>
            <button
              type="button"
              aria-pressed={favorite}
              aria-label={favorite ? "Bỏ yêu thích phim này" : "Thêm phim này vào danh sách yêu thích"}
              onClick={onToggleFavorite}
              className={`cp-btn ${favorite ? "cp-btn-primary" : "cp-btn-ghost"}`}
            >
              {favorite ? "Đã yêu thích" : "Thêm vào yêu thích"}
            </button>
          </div>
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-slate-300">{decodeUnicode(movie.content || "Đang cập nhật mô tả")}</p>

          <div className="mt-4 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
            <p><span className="font-semibold">Đạo diễn:</span> {decodeUnicode(directors.join(", ") || "Đang cập nhật")}</p>
            <p><span className="font-semibold">Diễn viên:</span> {decodeUnicode((movie.actor || []).join(", ") || "Đang cập nhật")}</p>
            <div>
              <p className="font-semibold">Thể loại:</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {(movie.category || []).length === 0 && <span>Đang cập nhật</span>}
                {(movie.category || []).map((item) => (
                  <Link
                    key={item.slug}
                    to={`/the-loai/${encodeURIComponent(item.slug)}`}
                    className="rounded-full border border-white/20 bg-white/5 px-2.5 py-1 text-xs text-slate-200 transition hover:border-[#e50914]/60 hover:text-white"
                  >
                    {decodeUnicode(item.name)}
                  </Link>
                ))}
              </div>
            </div>
            <div>
              <p className="font-semibold">Quốc gia:</p>
              <div className="mt-1 flex flex-wrap gap-2">
                {(movie.country || []).length === 0 && <span>Đang cập nhật</span>}
                {(movie.country || []).map((item) => (
                  <Link
                    key={item.slug}
                    to={`/quoc-gia/${encodeURIComponent(item.slug)}`}
                    className="rounded-full border border-white/20 bg-white/5 px-2.5 py-1 text-xs text-slate-200 transition hover:border-[#e50914]/60 hover:text-white"
                  >
                    {decodeUnicode(item.name)}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="cp-panel p-4 sm:p-6">
        <h2 className="mb-1 text-lg font-semibold text-white">Danh sách tập</h2>
        <p className="mb-3 text-xs text-slate-400">
          Tổng số tập khả dụng: {servers.reduce((total, server) => total + server.items.filter((ep) => ep.link_embed || ep.link_m3u8).length, 0)}
        </p>

        {servers.length === 0 && <p className="text-sm text-slate-400">Chưa có tập phim</p>}

        <div className="space-y-4">
          {servers.map((server, serverIndex) => (
            <div key={`${server.name}-${serverIndex}`}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{server.name}</p>
              <div className="flex flex-wrap gap-2">
                {server.items.map((episode, index) => {
                  const canPlay = episode.link_embed || episode.link_m3u8;
                  if (!canPlay) {
                    return (
                      <span
                        key={`${server.name}-${episode.name}-${index}`}
                        className="inline-flex min-h-[2.5rem] items-center rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 sm:text-sm"
                      >
                        {decodeUnicode(episode.name || `Tập ${index + 1}`)} (Không có nguồn phát)
                      </span>
                    );
                  }
                  const params = new URLSearchParams({
                    embedUrl: episode.link_embed || "",
                    m3u8Url: episode.link_m3u8 || "",
                    movieSlug: movie.slug,
                    episodeName: episode.name,
                    episodeSlug: episode.slug || "",
                    movieName: movie.name || movie.origin_name || movie.original_name || slug,
                    posterUrl: poster || "",
                    serverName: server.name,
                  });
                  return (
                    <Link
                      key={`${server.name}-${episode.name}-${index}`}
                      className="cp-btn cp-btn-primary text-xs sm:text-sm"
                      to={`/player?${params.toString()}`}
                    >
                      {decodeUnicode(episode.name || `Tập ${index + 1}`)}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
