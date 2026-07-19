import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

describe("HomePage desktop layout", () => {
  it("keeps the favorites section narrower than the expanded desktop shell", () => {
    const homePageSource = readFileSync(join(repoRoot, "src/pages/HomePage.tsx"), "utf8");
    const stylesheet = readFileSync(join(repoRoot, "src/index.css"), "utf8");

    expect(homePageSource).toContain('className="cp-reveal cp-home-favorites-section"');
    expect(stylesheet).toMatch(
      /\.cp-app-shell--desktop \.cp-home-favorites-section\s*\{[^}]*max-width:\s*75rem;[^}]*margin-inline:\s*auto;/s,
    );
  });
});
