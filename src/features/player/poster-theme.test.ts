import { describe, expect, it } from "vitest";
import { createPosterThemeFallback, rgbToPosterTheme } from "./poster-theme";

describe("poster theme", () => {
  it("creates stable color variables from a poster url without embedding the url", () => {
    const theme = createPosterThemeFallback("https://img.example/poster.jpg");

    expect(theme.accent).toContain("hsl(");
    expect(theme.soft).toContain("hsl(");
    expect(theme.rgb).toMatch(/\d+ \d+ \d+/);
    expect(theme.accent).not.toContain("poster.jpg");
    expect(theme.soft).not.toContain("poster.jpg");
  });

  it("converts sampled poster pixels into app-safe theme colors", () => {
    const theme = rgbToPosterTheme(180, 80, 40);

    expect(theme.accent).toBe("hsl(17 64% 43%)");
    expect(theme.soft).toBe("hsl(17 54% 55%)");
    expect(theme.rgb).toBe("180 80 40");
  });
});
