import { useEffect, useState } from "react";
import { groupMoviesBySeries } from "../../lib/series-grouping";
import { searchMoviePage } from "../../services/phimapi/catalog";
import type { Movie } from "../../types/movie";

interface SeriesSeasonsState {
  seasons: Movie[];
  loading: boolean;
}

export function useSeriesSeasons(movie: Movie | undefined, enabled: boolean): SeriesSeasonsState {
  const [state, setState] = useState<SeriesSeasonsState>({ seasons: [], loading: false });

  useEffect(() => {
    const tmdbId = movie?.tmdb?.type === "tv" && movie.tmdb.id ? String(movie.tmdb.id) : "";
    if (!enabled || !movie || !tmdbId) {
      setState({ seasons: movie ? [movie] : [], loading: false });
      return;
    }

    let cancelled = false;
    const queries = Array.from(new Set([movie.origin_name, movie.original_name, movie.name]
      .map((value) => String(value || "").trim())
      .filter((value) => value.length >= 2)))
      .slice(0, 2);

    setState((current) => ({ seasons: current.seasons.length > 0 ? current.seasons : [movie], loading: true }));

    Promise.allSettled(queries.map((query) => searchMoviePage(query, 1, { limit: 64 })))
      .then((results) => {
        if (cancelled) return;
        const candidates = [
          movie,
          ...results.flatMap((result) => result.status === "fulfilled" ? result.value.items ?? [] : []),
        ].filter((candidate) =>
          candidate.tmdb?.type === "tv"
          && candidate.tmdb?.id
          && String(candidate.tmdb.id) === tmdbId
        );

        const group = groupMoviesBySeries(candidates).find((item) => item.key === `series:tmdb:${tmdbId}`);
        setState({ seasons: group?.seasons.length ? group.seasons : [movie], loading: false });
      })
      .catch(() => {
        if (!cancelled) setState({ seasons: [movie], loading: false });
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, movie]);

  return state;
}
