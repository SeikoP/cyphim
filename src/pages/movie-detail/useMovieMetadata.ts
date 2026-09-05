import { useEffect, useState } from "react";
import { getMovieKeywords, getMoviePeople } from "../../services/phimapi/detail";
import type { MovieKeyword, MoviePerson } from "../../types/phimapi";

export interface MovieMetadataState {
  people: MoviePerson[];
  keywords: MovieKeyword[];
  loading: boolean;
}

export function useMovieMetadata(slug: string): MovieMetadataState {
  const [state, setState] = useState<MovieMetadataState>({ people: [], keywords: [], loading: false });

  useEffect(() => {
    if (!slug) {
      setState({ people: [], keywords: [], loading: false });
      return;
    }

    let cancelled = false;
    setState({ people: [], keywords: [], loading: true });
    Promise.allSettled([getMoviePeople(slug), getMovieKeywords(slug)]).then(([peopleResult, keywordResult]) => {
      if (cancelled) return;
      setState({
        people: peopleResult.status === "fulfilled" ? peopleResult.value : [],
        keywords: keywordResult.status === "fulfilled" ? keywordResult.value : [],
        loading: false,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  return state;
}
