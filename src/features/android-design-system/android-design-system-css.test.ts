import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const cssPath = join(process.cwd(), "src/features/android-design-system/android-design-system.css");

describe("Android design system CSS contract", () => {
  it("defines the compact type and pill geometry tokens", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(".cp-app-shell--android.cp-app-shell--android-design");
    expect(css).toContain("--cp-android-type-caption: 0.625rem");
    expect(css).toContain("--cp-android-type-chip: 0.6875rem");
    expect(css).toContain("--cp-android-type-button: 0.75rem");
    expect(css).toContain("--cp-android-type-body: 0.8125rem");
    expect(css).toContain("--cp-android-control-height: 44px");
    expect(css).toContain("--cp-android-control-radius: 9999px");
  });

  it("keeps control labels on one line and overflow groups horizontal", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain("white-space: nowrap");
    expect(css).toContain("text-overflow: ellipsis");
    expect(css).toContain("overflow-x: auto");
    expect(css).toContain("flex-wrap: nowrap");
  });

  it("uses the CyPhim coral action recipe and keeps green for selected state", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain("linear-gradient(180deg, rgb(var(--cp-accent-rgb) / 0.16)");
    expect(css).toContain("color: #fff4e8");
    expect(css).toContain("--cp-android-selected-rgb: 34 197 94");
    expect(css).toContain(":focus-visible");
    expect(css).toContain(":disabled");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });

  it("locks discovery and the Home open action to the Android pill contract", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(".cp-android-discovery-search .cp-btn-primary");
    expect(css).toContain(".cp-android-primary-list-item > .cp-btn-primary");
    expect(css).toContain("border-radius: var(--cp-android-control-radius)");
    expect(css).toContain("min-height: var(--cp-android-control-height)");
  });

  it("never emits unscoped base button or chip selectors", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).not.toMatch(/^\.cp-(?:btn|chip)\b/m);
  });

  it("loads after the shared application stylesheet", () => {
    const mainSource = readFileSync(join(process.cwd(), "src/main.tsx"), "utf8");
    const sharedIndex = mainSource.indexOf('import "./index.css"');
    const androidIndex = mainSource.indexOf(
      'import "./features/android-design-system/android-design-system.css"'
    );

    expect(sharedIndex).toBeGreaterThanOrEqual(0);
    expect(androidIndex).toBeGreaterThan(sharedIndex);
  });

  it("styles the typed primitive hooks inside the Android scope", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(".cp-android-control-label");
    expect(css).toContain(".cp-android-segmented");
    expect(css).toContain(".cp-android-badge--success");
  });
});
