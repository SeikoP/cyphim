import { useEffect, useState } from "react";
import { getReleaseYears } from "../../services/phimapi/catalog";

function fallbackYears(): number[] {
  const currentYear = new Date().getFullYear();
  return Array.from({ length: currentYear - 1999 }, (_, index) => currentYear - index);
}

export function useReleaseYears() {
  const [years, setYears] = useState<number[]>(fallbackYears);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => getReleaseYears())
      .then((nextYears) => {
        if (!cancelled && nextYears.length > 0) setYears(nextYears);
      })
      .catch(() => {
        // Keep the local year range when the optional taxonomy endpoint is unavailable.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  return { years, loading };
}
