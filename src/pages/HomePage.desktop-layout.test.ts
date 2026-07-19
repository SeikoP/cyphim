import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

describe("HomePage desktop layout", () => {
  it("matches sibling width and spotlight height for desktop favorites", () => {
    const homePageSource = readFileSync(join(repoRoot, "src/pages/HomePage.tsx"), "utf8");
    const stylesheet = readFileSync(join(repoRoot, "src/index.css"), "utf8");

    expect(homePageSource).not.toContain("cp-home-favorites-section");
    expect(stylesheet).not.toContain(".cp-app-shell--desktop .cp-home-favorites-section");
    expect(homePageSource).toContain('className="cp-home-favorite-card__backdrop"');
    expect(homePageSource).toContain("cp-home-favorite-card__poster-image");
    expect(stylesheet).toMatch(/\.cp-home-favorites-layout\s*\{[^}]*height:\s*23rem;/s);
    expect(stylesheet).toMatch(/\.cp-home-favorite-card\s*\{[^}]*min-height:\s*0;/s);
    expect(stylesheet).toMatch(/\.cp-home-favorite-card__poster-image\s*\{[^}]*object-fit:\s*contain;/s);
    expect(stylesheet).toMatch(/\.cp-home-favorite-hero__poster img\s*\{[^}]*object-fit:\s*contain;/s);
    expect(stylesheet).toMatch(
      /\.cp-home-favorite-grid\s*\{[^}]*height:\s*100%;[^}]*min-height:\s*0;[^}]*grid-auto-rows:\s*minmax\(0,\s*1fr\);/s,
    );
  });
});
