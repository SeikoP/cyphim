import { useEffect, useState } from "react";
import { getHomeLatestMovies } from "../../services/phimapi/catalog";
import type { Movie } from "../../types/movie";

export function useHomeLatestMovies(limit: number) {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getHomeLatestMovies()
      .then((items) => { if (!cancelled) setMovies(items.slice(0, limit)); })
      .catch(() => { if (!cancelled) { setMovies([]); setError(true); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [limit]);

  return { movies, loading, error };
}
