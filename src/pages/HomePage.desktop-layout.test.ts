import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

describe("HomePage desktop layout", () => {
  it("uses a compact single-row favorites rail", () => {
    const homePageSource = readFileSync(join(repoRoot, "src/pages/HomePage.tsx"), "utf8");
    const favoritesSource = readFileSync(join(repoRoot, "src/components/HomeFavoritesSection.tsx"), "utf8");
    const stylesheet = readFileSync(join(repoRoot, "src/index.css"), "utf8");

    expect(homePageSource).toContain("<HomeFavoritesSection");
    expect(homePageSource).not.toContain("cp-home-favorites-layout");
    expect(favoritesSource).toContain('aria-label="Phim yêu thích"');
    expect(favoritesSource).toContain("cp-home-favorite-rail-card__poster");
    expect(stylesheet).toMatch(
      /\.cp-home-favorite-rail\s*\{[^}]*grid-auto-flow:\s*column;[^}]*overflow-x:\s*auto;[^}]*scroll-snap-type:\s*x proximity;/s,
    );
    expect(stylesheet).toMatch(/\.cp-home-favorite-rail-card__poster\s*\{[^}]*aspect-ratio:\s*2\s*\/\s*3;/s);
    expect(stylesheet).toMatch(/\.cp-home-favorite-rail-card__poster img\s*\{[^}]*object-fit:\s*cover;/s);
  });
});
