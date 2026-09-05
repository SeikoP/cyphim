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
});
