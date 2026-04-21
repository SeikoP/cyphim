import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { decodeUnicode, getPosterUrl, searchMovies } from "../services/api";
import type { Movie } from "../types/movie";

export function SearchPage() {
  const [params] = useSearchParams();
  const keyword = params.get("keyword") || "";
  const [inputKeyword, setInputKeyword] = useState(keyword);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    setInputKeyword(keyword);
  }, [keyword]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!keyword.trim()) {
        setMovies([]);
        return;
      }
      setLoading(true);
      try {
        const items = await searchMovies(keyword);
        if (!cancelled) setMovies(items);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [keyword]);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = inputKeyword.trim();
    if (!next) return;
    navigate(`/tim-kiem?keyword=${encodeURIComponent(next)}`);
  };

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="cp-panel mb-6 p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Tìm kiếm phim</h1>
        <p className="mt-2 text-sm text-slate-300">Nhập tên Việt, tên gốc hoặc từ khóa gần đúng để tìm nhanh hơn.</p>

        <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={inputKeyword}
            onChange={(event) => setInputKeyword(event.target.value)}
            placeholder="Ví dụ: Conan, Demon Slayer, Song Hye Kyo..."
            className="cp-input"
          />
          <button
            type="submit"
            aria-label="Tìm kiếm phim"
            className="cp-btn cp-btn-primary px-5"
          >
            Tìm phim
          </button>
        </form>

        <p className="mt-3 text-sm text-slate-300">
          {keyword.trim() ? `Đang tìm theo: "${keyword}" • ${movies.length} kết quả` : "Chưa có từ khóa tìm kiếm"}
        </p>
      </div>

      {loading && (
        <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <LoadingSkeleton rows={4} />
          <LoadingSkeleton rows={4} />
          <LoadingSkeleton rows={4} className="hidden xl:block" />
        </div>
      )}

      {!loading && keyword.trim() && movies.length === 0 && (
        <div className="cp-panel mb-4 px-4 py-4 text-sm text-slate-300">
          Không tìm thấy phim phù hợp. Hãy thử rút gọn từ khóa hoặc dùng tên gốc của phim.
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {movies.map((movie) => {
          const title = decodeUnicode(movie.name || movie.origin_name || movie.original_name || movie.slug);
          const origin = decodeUnicode(movie.origin_name || movie.original_name || "Không rõ tên gốc");
          const episode = decodeUnicode(movie.current_episode || movie.episode_current || "Đang cập nhật");

          return (
            <button
              key={`${movie.slug}-${movie._id ?? ""}`}
              type="button"
              onClick={() => navigate(`/phim/${movie.slug}`)}
              className="cp-panel flex items-start gap-3 p-3 text-left transition hover:-translate-y-0.5 hover:border-white/20"
            >
              <img
                src={getPosterUrl(movie)}
                alt={title}
                className="h-24 w-16 shrink-0 rounded-lg object-cover"
                loading="lazy"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{title}</p>
                <p className="mt-1 text-xs text-slate-300">{origin}</p>
                <p className="mt-2 text-xs text-slate-400">{episode}</p>
                <div className="mt-2 flex flex-wrap gap-1 text-[11px] text-slate-300">
                  <span className="rounded bg-white/10 px-1.5 py-0.5">{movie.year || "N/A"}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5">{decodeUnicode(movie.quality || "N/A")}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5">{decodeUnicode(movie.lang || "N/A")}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
