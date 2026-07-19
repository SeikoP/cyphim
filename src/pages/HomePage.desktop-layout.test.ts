import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

describe("HomePage desktop layout", () => {
  it("keeps the GitHub 8fb1f66 favorites composition", () => {
    const homePageSource = readFileSync(join(repoRoot, "src/pages/HomePage.tsx"), "utf8");
    const stylesheet = readFileSync(join(repoRoot, "src/index.css"), "utf8");

    expect(homePageSource).not.toContain("cp-home-favorites-section");
    expect(stylesheet).not.toContain(".cp-app-shell--desktop .cp-home-favorites-section");
    expect(homePageSource).not.toContain("cp-home-favorite-card__backdrop");
    expect(homePageSource).not.toContain("cp-home-favorite-card__poster-image");
    expect(homePageSource).toContain("h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]");
    expect(stylesheet).toMatch(/\.cp-home-favorite-card__surface img\s*\{[^}]*object-fit:\s*cover;/s);
    expect(stylesheet).toMatch(/\.cp-home-favorite-hero__body\s*\{[^}]*max-width:\s*min\(100%,\s*38rem\);/s);
    expect(stylesheet).toMatch(
      /\.cp-home-favorite-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);[^}]*align-content:\s*start;[^}]*grid-auto-rows:\s*1fr;/s,
    );
    expect(stylesheet).not.toMatch(/\.cp-home-favorites-layout\s*\{[^}]*height:/s);
  });
});
