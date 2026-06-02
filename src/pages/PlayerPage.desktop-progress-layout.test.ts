import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

function readIndexCss(): string {
  return readFileSync(join(repoRoot, "src/index.css"), "utf8");
}

function extractCssRule(css: string, selector: string): string {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`, "m"));
  return match?.[1] ?? "";
}

describe("desktop player progress layout", () => {
  it("lets the desktop progress bar stretch with the WebView width", () => {
    const css = readIndexCss();
    const overlayBottom = extractCssRule(css, ".cp-player-desktop-overlay-modern__bottom");
    const progressFooter = extractCssRule(css, ".cp-player-desktop-progress-footer");

    expect(overlayBottom).toContain("max-width: none");
    expect(progressFooter).toContain("width: 100%");
    expect(progressFooter).toContain("max-width: none");
    expect(overlayBottom).not.toContain("52rem");
    expect(progressFooter).not.toContain("52rem");
  });
});
