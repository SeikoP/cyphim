import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("Android episode rail CSS contract", () => {
  it("keeps options-sheet episode targets at least 48px tall", () => {
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const rule = css.match(
      /\.cp-mobile-player-sheet\s+\.cp-soft-list--player-sheet\s+\.cp-episode-grid-compact\s+\.cp-btn,[^}]+\}/
    )?.[0] || "";

    expect(rule).toContain("min-height: 3rem");
  });
});
