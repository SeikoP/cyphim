import { useEffect, useState } from "react";
import { getMoviePeople } from "../../services/phimapi/detail";
import type { MoviePerson } from "../../types/phimapi";

export interface MovieMetadataState {
  people: MoviePerson[];
  loading: boolean;
}

export function useMovieMetadata(slug: string): MovieMetadataState {
  const [state, setState] = useState<MovieMetadataState>({ people: [], loading: false });

  useEffect(() => {
    if (!slug) {
      setState({ people: [], loading: false });
      return;
    }

    let cancelled = false;
    setState({ people: [], loading: true });
    getMoviePeople(slug).then((people) => {
      if (cancelled) return;
      setState({ people, loading: false });
    }).catch(() => {
      if (!cancelled) setState({ people: [], loading: false });
    });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  return state;
}
