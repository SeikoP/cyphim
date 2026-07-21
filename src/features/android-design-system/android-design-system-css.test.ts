import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const cssPath = join(process.cwd(), "src/features/android-design-system/android-design-system.css");
const sharedCssPath = join(process.cwd(), "src/index.css");

describe("Android design system CSS contract", () => {
  it("defines the compact type and pill geometry tokens", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(".cp-app-shell--android.cp-app-shell--android-design");
    expect(css).toContain("--cp-android-type-caption: 0.625rem");
    expect(css).toContain("--cp-android-type-chip: 0.6875rem");
    expect(css).toContain("--cp-android-type-button: 0.6875rem");
    expect(css).toContain("--cp-android-type-body: 0.8125rem");
    expect(css).toContain("--cp-android-control-height: 48px");
    expect(css).toContain("--cp-android-control-radius: 9999px");
    expect(css).toContain("--cp-android-touch-gap: 8px");
    expect(css).toContain("--cp-android-feedback-duration: 100ms");
  });

  it("defines safe-area and immediate touch feedback contracts", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain("--cp-android-safe-top: env(safe-area-inset-top, 0px)");
    expect(css).toContain("--cp-android-safe-bottom: env(safe-area-inset-bottom, 0px)");
    expect(css).toContain("touch-action: manipulation");
    expect(css).toContain("transition-duration: var(--cp-android-feedback-duration)");
  });

  it("applies the Android shell contract to header and bottom navigation", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(":where(.cp-android-appbar-button, .cp-android-account-button)");
    expect(css).toContain(".cp-android-bottom-nav__item");
    expect(css).toContain("padding-bottom: calc(0.8rem + var(--cp-android-safe-bottom))");
    expect(css).toContain("gap: var(--cp-android-touch-gap)");
    expect(css).toContain("outline: 2px solid rgb(var(--cp-accent-rgb))");
  });

  it("keeps long Android account labels from overlapping the badge", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(".cp-android-account-button > span:last-child");
    expect(css).toContain(".cp-android-account-button > span:last-child > span");
    expect(css).toContain("max-width: min(46vw, 10.5rem)");
    expect(css).toContain("flex: 0 0 auto");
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
    const primaryRule = css.match(
      /:where\(\.cp-btn-primary, \.cp-android-pill--primary\)\s*\{[^}]+\}/
    )?.[0] || "";

    expect(css).toContain("linear-gradient(180deg, rgb(var(--cp-accent-rgb) / 0.16)");
    expect(css).toContain("color: #fff4e8");
    expect(primaryRule).toContain("min-width: 4rem");
    expect(css).toContain("--cp-android-selected-rgb: 34 197 94");
    expect(css).toContain(":focus-visible");
    expect(css).toContain(":disabled");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });

  it("keeps the original restrained Android color palette", () => {
    const css = readFileSync(cssPath, "utf8");
    const sharedCss = readFileSync(sharedCssPath, "utf8");

    expect(`${css}\n${sharedCss}`).not.toContain("--cp-android-spectrum-");
    expect(css).not.toContain("radial-gradient(circle at 12% 0%");
    expect(css).toContain("border-color: rgb(var(--cp-accent-rgb) / 0.28)");
    expect(css).toContain("background: rgb(255 255 255 / 0.055)");
    expect(sharedCss).toContain(".cp-android-browse-control");
    expect(sharedCss).toContain("rgba(12, 15, 23, 0.84)");
  });

  it("removes shared helper copy and compacts only Android buttons", () => {
    const css = readFileSync(cssPath, "utf8");
    const sharedCss = readFileSync(sharedCssPath, "utf8");
    const accountSource = readFileSync(join(process.cwd(), "src/pages/AccountHubPage.tsx"), "utf8");
    const settingsSource = readFileSync(join(process.cwd(), "src/pages/SettingsPage.tsx"), "utf8");
    const watchlistSource = readFileSync(join(process.cwd(), "src/pages/WatchlistPage.tsx"), "utf8");
    const movieDetailSource = readFileSync(join(process.cwd(), "src/pages/MovieDetailPage.tsx"), "utf8");

    expect(sharedCss).toContain(".cp-helper-text");
    expect(sharedCss).toContain(".cp-subtitle:not(.cp-movie-origin-title)");
    expect(sharedCss).toContain("display: none");
    expect(css).toContain("--cp-android-button-height: 40px");
    expect(css).toContain("--cp-android-type-button: 0.6875rem");
    expect(sharedCss).toContain("min-height: 2.75rem");
    expect(accountSource).toContain("cp-subtitle");
    expect(settingsSource).toContain("cp-helper-text");
    expect(watchlistSource).toContain("cp-helper-text");
    expect(movieDetailSource).toContain("cp-movie-origin-title");
  });

  it("locks discovery and the Home open action to the Android pill contract", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(".cp-android-discovery-search .cp-btn-primary");
    expect(css).toContain(".cp-android-primary-list-item > .cp-btn-primary");
    expect(css).toContain("border-radius: var(--cp-android-control-radius)");
    expect(css).toContain("min-height: var(--cp-android-button-height)");
    expect(css).toContain("min-width: 4rem");
  });

  it("keeps episode targets comfortable for one-handed Android use", () => {
    const css = readFileSync(cssPath, "utf8");

    expect(css).toContain(".cp-android-episode-card");
    expect(css).toContain("min-height: var(--cp-android-button-height)");
    expect(css).toContain("overscroll-behavior-inline: contain");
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
