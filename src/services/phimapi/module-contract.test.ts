import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CatalogBrowseFilters } from "../../types/phimapi";
import { getCatalogMovies } from "./catalog";
import { getMovieDetail } from "./detail";
import { searchMovies } from "./search";

describe("PhimAPI module boundaries", () => {
  it("exposes focused catalog, detail, and search entry points", () => {
    const filters: CatalogBrowseFilters = { language: "vietsub" };
    expect(filters.language).toBe("vietsub");
    expect(typeof getCatalogMovies).toBe("function");
    expect(typeof getMovieDetail).toBe("function");
    expect(typeof searchMovies).toBe("function");
  });

  it("keeps application source off the legacy api barrel", () => {
    const root = join(process.cwd(), "src");
    const files = [
      "components/Header.tsx", "components/HomeFavoritesSection.tsx", "components/MovieCard.tsx", "components/WatchlistMovieCard.tsx",
      "lib/android-discovery-session.ts", "pages/AccountHubPage.tsx", "pages/ActorPage.tsx", "pages/CatalogPage.tsx",
      "pages/HistoryPage.tsx", "pages/HomePage.tsx", "pages/KeywordPage.tsx", "pages/MovieDetailPage.tsx", "pages/RankingPage.tsx",
      "pages/SearchPage.tsx", "pages/SettingsPage.tsx", "pages/WatchlistPage.tsx", "pages/history/HistoryMovieGroupCard.tsx",
      "pages/player-runtime/usePlaybackRuntime.ts", "services/movie-status.ts", "services/playable-movie.ts",
    ].map((file) => join(root, file));
    const activeLegacyImports = files.filter((file) => /services[\\/]api|from ["']\.\.?[\\/]api["']/.test(readFileSync(file, "utf8")));
    expect(activeLegacyImports).toEqual([]);
  });
});
