import { useEffect, useState } from "react";
import { groupMoviesBySeries } from "../../lib/series-grouping";
import { readRuntimeCache, writeRuntimeCache } from "../../runtime/cache/runtime-cache";
import { searchMoviePage } from "../../services/phimapi/catalog";
import type { Movie } from "../../types/movie";

const SERIES_SEASONS_CACHE_TTL = 12 * 60 * 60 * 1000;
const SERIES_SEASONS_CACHE_PREFIX = "series_seasons_v1_";
const EMPTY_SERIES_SEASONS: Movie[] = [];

interface SeriesSeasonsState {
  seasons: Movie[];
  loading: boolean;
}

export function useSeriesSeasons(movie: Movie | undefined, enabled: boolean, seededSeasons: Movie[] = EMPTY_SERIES_SEASONS): SeriesSeasonsState {
  const [state, setState] = useState<SeriesSeasonsState>({ seasons: [], loading: false });

  useEffect(() => {
    const tmdbId = movie?.tmdb?.type === "tv" && movie.tmdb.id ? String(movie.tmdb.id) : "";
    if (!enabled || !movie || !tmdbId) {
      setState({ seasons: movie ? [movie] : [], loading: false });
      return;
    }

    const sameSeriesSeed = seededSeasons.filter((candidate) =>
      candidate.tmdb?.type === "tv"
      && candidate.tmdb?.id
      && String(candidate.tmdb.id) === tmdbId
    );
    const seededGroup = groupMoviesBySeries([movie, ...sameSeriesSeed])
      .find((item) => item.key === `series:tmdb:${tmdbId}`);

    const cacheKey = `${SERIES_SEASONS_CACHE_PREFIX}${tmdbId}`;
    const cachedSeasons = readRuntimeCache<Movie[]>(cacheKey, SERIES_SEASONS_CACHE_TTL);
    if (cachedSeasons?.length) {
      const cachedCandidates = [
        movie,
        ...sameSeriesSeed,
        ...cachedSeasons.filter((candidate) => candidate.slug !== movie.slug),
      ];
      const cachedGroup = groupMoviesBySeries(cachedCandidates).find((item) => item.key === `series:tmdb:${tmdbId}`);
      setState({ seasons: cachedGroup?.seasons.length ? cachedGroup.seasons : [movie], loading: false });
      return;
    }

    let cancelled = false;
    const stripSeasonSuffix = (value: string) => value
      .replace(/\s*[-–—:]?\s*\(?\b(?:season|mùa|phần)\s*\d+\b\)?\s*$/iu, "")
      .trim();
    const queries = Array.from(new Set([movie.origin_name, movie.original_name, movie.name]
      .flatMap((value) => {
        const raw = String(value || "").trim();
        return raw ? [raw, stripSeasonSuffix(raw)] : [];
      })
      .filter((value) => value.length >= 2)))
      .slice(0, 3);

    setState({
      seasons: seededGroup?.seasons.length ? seededGroup.seasons : [movie],
      loading: true,
    });

    Promise.allSettled(queries.map((query) => searchMoviePage(query, 1, { limit: 64 })))
      .then((results) => {
        if (cancelled) return;
        const candidates = [
          movie,
          ...sameSeriesSeed,
          ...results.flatMap((result) => result.status === "fulfilled" ? result.value.items ?? [] : []),
        ].filter((candidate) =>
          candidate.tmdb?.type === "tv"
          && candidate.tmdb?.id
          && String(candidate.tmdb.id) === tmdbId
        );

        const group = groupMoviesBySeries(candidates).find((item) => item.key === `series:tmdb:${tmdbId}`);
        const seasons = group?.seasons.length ? group.seasons : [movie];
        writeRuntimeCache(cacheKey, seasons);
        setState({ seasons, loading: false });
      })
      .catch(() => {
        if (!cancelled) setState({ seasons: [movie], loading: false });
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, movie, seededSeasons]);

  return state;
}
