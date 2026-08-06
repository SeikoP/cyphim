# Android Design System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and apply a compact Android-only design system for CyPhim's React WebView without changing desktop/web or player surfaces.

**Architecture:** A pure route policy adds an Android design-scope class only on Home, Search, Movie Detail, Account, and Settings. A feature-local CSS contract and typed React primitives standardize pills, typography, color, overflow, and interaction states inside that scope; the existing desktop selectors remain untouched.

**Tech Stack:** React 18, TypeScript 5.6, React Router 6, Tailwind CSS 3, CSS variables, Vitest, Testing Library.

## Global Constraints

- Scope only React WebView Android pages: Home, Search, Movie Detail, Account, Settings, and their Android header/navigation/search surfaces.
- Do not change desktop/web, PlayerPage, Kotlin, XML, Gradle, routes, APIs, data, copy, or sync policy.
- Primary action color is the existing coral `--cp-accent-rgb`; green is reserved for selected/success state.
- Typography: metadata `10px`, chips/badges/segments `11px`, buttons `12px`, body `13px`, section titles `15-18px`.
- Interactive controls keep a minimum `44px` hit area.
- Buttons, links, chips, badges, tabs, and segmented items never wrap; overflowing groups scroll horizontally and isolated labels ellipsize.
- Preserve all unrelated dirty-worktree changes and stage only task files.
- Use TDD: observe every new test fail before implementing the matching production behavior.

---

### Task 1: Android route scope policy

**Files:**
- Create: `src/features/android-design-system/android-design-scope.ts`
- Create: `src/features/android-design-system/android-design-scope.test.ts`
- Modify: `src/App.tsx`
- Modify: `src/AppShell.test.tsx`

**Interfaces:**
- Produces: `isAndroidDesignSystemRoute(pathname: string): boolean`.
- Produces: root class `cp-app-shell--android-design` only when the runtime is `android-compact` and the current route is in scope.

- [ ] **Step 1: Write the failing route-policy test**

```ts
import { describe, expect, it } from "vitest";
import { isAndroidDesignSystemRoute } from "./android-design-scope";

describe("isAndroidDesignSystemRoute", () => {
  it.each(["/", "/tim-kiem", "/phim/one-piece", "/tai-khoan", "/cai-dat"])("includes %s", (path) => {
    expect(isAndroidDesignSystemRoute(path)).toBe(true);
  });

  it.each(["/player", "/danh-sach/phim-bo", "/admin"])("excludes %s", (path) => {
    expect(isAndroidDesignSystemRoute(path)).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test and verify RED**

Run: `pnpm test -- src/features/android-design-system/android-design-scope.test.ts`

Expected: FAIL because `android-design-scope` does not exist.

- [ ] **Step 3: Implement the pure route policy**

```ts
const EXACT_ROUTES = new Set(["/", "/tim-kiem", "/tai-khoan", "/cai-dat"]);

export function isAndroidDesignSystemRoute(pathname: string): boolean {
  return EXACT_ROUTES.has(pathname) || pathname.startsWith("/phim/");
}
```

- [ ] **Step 4: Add the failing AppShell scope assertions**

Extend `src/AppShell.test.tsx` to verify Android `/` has `cp-app-shell--android-design`, Android `/player` does not, and desktop `/` does not.

- [ ] **Step 5: Run AppShell tests and verify RED**

Run: `pnpm test -- src/AppShell.test.tsx`

Expected: FAIL because `AppShell` does not yet emit the scope class.

- [ ] **Step 6: Add the route-gated root class**

Import `isAndroidDesignSystemRoute` in `src/App.tsx`, compute:

```ts
const useAndroidDesignSystem = isAndroidCompact && isAndroidDesignSystemRoute(location.pathname);
```

Append `cp-app-shell--android-design` to the shell class only when the value is true.

- [ ] **Step 7: Run focused tests and commit**

Run: `pnpm test -- src/features/android-design-system/android-design-scope.test.ts src/AppShell.test.tsx`

Expected: PASS.

Commit: `feat: scope Android design system routes`

---

### Task 2: Android tokens and CSS control contract

**Files:**
- Create: `src/features/android-design-system/android-design-system.css`
- Create: `src/features/android-design-system/android-design-system-css.test.ts`
- Modify: `src/main.tsx`

**Interfaces:**
- Consumes: `.cp-app-shell--android.cp-app-shell--android-design` from Task 1.
- Produces: scoped tokens `--cp-android-type-*`, `--cp-android-control-*`, and shared Android styling for existing `cp-btn`, `cp-chip`, input, title, tab, and source-selector classes.

- [ ] **Step 1: Write the failing CSS contract test**

Read `android-design-system.css` and assert it contains the exact Android scope, `--cp-android-type-button: 0.75rem`, `--cp-android-type-chip: 0.6875rem`, `--cp-android-type-body: 0.8125rem`, `min-height: 44px`, `border-radius: 9999px`, `white-space: nowrap`, `text-overflow: ellipsis`, horizontal overflow, coral primary action, green selected state, focus-visible, disabled, and reduced-motion rules. Also assert no unscoped selector starts with `.cp-btn` or `.cp-chip`.

- [ ] **Step 2: Run the CSS contract and verify RED**

Run: `pnpm test -- src/features/android-design-system/android-design-system-css.test.ts`

Expected: FAIL because the CSS file does not exist.

- [ ] **Step 3: Implement scoped tokens and states**

Start the stylesheet with:

```css
.cp-app-shell--android.cp-app-shell--android-design {
  --cp-android-type-caption: 0.625rem;
  --cp-android-type-chip: 0.6875rem;
  --cp-android-type-button: 0.75rem;
  --cp-android-type-body: 0.8125rem;
  --cp-android-type-section: 0.9375rem;
  --cp-android-type-page: 1.0625rem;
  --cp-android-selected-rgb: 34 197 94;
  --cp-android-control-height: 44px;
  --cp-android-control-radius: 9999px;
}
```

Add only selectors prefixed by the exact scope. Existing action classes become single-line pills; interactive chips retain a `44px` hit area; non-interactive badges stay visually compact; tabs/chip rows use `display:flex`, `flex-wrap:nowrap`, and `overflow-x:auto`; selected controls use `--cp-android-selected-rgb`; primary actions retain `--cp-accent-rgb`; text utilities and `cp-title-*` are reduced only inside this scope.

- [ ] **Step 4: Import the stylesheet after `index.css`**

```ts
import "./index.css";
import "./features/android-design-system/android-design-system.css";
```

- [ ] **Step 5: Run the CSS contract and build**

Run: `pnpm test -- src/features/android-design-system/android-design-system-css.test.ts`

Run: `pnpm run vite:build`

Expected: both PASS.

Commit: `feat: add Android design tokens`

---

### Task 3: Typed Android control primitives

**Files:**
- Create: `src/features/android-design-system/AndroidAction.tsx`
- Create: `src/features/android-design-system/AndroidAction.test.tsx`
- Create: `src/features/android-design-system/AndroidChoice.tsx`
- Create: `src/features/android-design-system/AndroidChoice.test.tsx`
- Create: `src/features/android-design-system/AndroidSegmentedControl.tsx`
- Create: `src/features/android-design-system/AndroidSegmentedControl.test.tsx`
- Create: `src/features/android-design-system/AndroidSearchField.tsx`
- Create: `src/features/android-design-system/AndroidSearchField.test.tsx`

**Interfaces:**
- Produces: `AndroidPillButton`, `AndroidPillLink`, `AndroidChip`, `AndroidBadge`, `AndroidSegmentedControl`, and `AndroidSearchField`.
- All components accept `className` for layout only and always include stable `cp-android-*` contract classes.

- [ ] **Step 1: Write failing behavior tests**

Test that actions forward click/disabled/loading behavior, links preserve `to`, chips and segmented items expose `aria-pressed`, badges are non-interactive, search fields forward label/value/change, and every label has a no-wrap contract class.

- [ ] **Step 2: Run primitive tests and verify RED**

Run: `pnpm test -- src/features/android-design-system/AndroidAction.test.tsx src/features/android-design-system/AndroidChoice.test.tsx src/features/android-design-system/AndroidSegmentedControl.test.tsx src/features/android-design-system/AndroidSearchField.test.tsx`

Expected: FAIL because the modules do not exist.

- [ ] **Step 3: Implement minimal typed primitives**

Use narrow props based on native React attributes. Action variants map to existing color roles:

```ts
export type AndroidActionVariant = "primary" | "secondary" | "ghost" | "danger";
```

The segmented interface is:

```ts
export interface AndroidSegmentOption<T extends string> {
  value: T;
  label: string;
}

interface AndroidSegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: AndroidSegmentOption<T>[];
  onChange: (value: T) => void;
  className?: string;
}
```

Keep each component render-only and below the repository function-size limit.

- [ ] **Step 4: Run primitive tests and typecheck**

Run: `pnpm test -- src/features/android-design-system/*.test.tsx`

Run: `pnpm run typecheck`

Expected: PASS.

Commit: `feat: add Android control primitives`

---

### Task 4: Migrate shared Android search and settings controls

**Files:**
- Create: `src/components/AndroidDiscoveryShell.test.tsx`
- Modify: `src/components/AndroidDiscoveryShell.tsx`
- Modify: `src/pages/SettingsPage.tsx`
- Modify: `src/pages/SettingsPage.test.tsx`

**Interfaces:**
- Consumes: `AndroidPillButton` and `AndroidSearchField` from Task 3.
- Produces: compact one-line Android discovery form and a stable `cp-android-preference-pill` hook for Android settings options.

- [ ] **Step 1: Write failing discovery-shell tests**

Render `AndroidDiscoveryShell`; assert the textbox and submit action expose `cp-android-search-field` and `cp-android-pill`, submit still calls the form handler, and the summary remains normal content rather than being truncated as a control.

- [ ] **Step 2: Run the discovery test and verify RED**

Run: `pnpm test -- src/components/AndroidDiscoveryShell.test.tsx`

Expected: FAIL because the shell still uses raw `input` and `button`.

- [ ] **Step 3: Replace only Android discovery controls**

Use:

```tsx
<AndroidSearchField
  value={searchValue}
  onChange={(event) => onSearchChange(event.target.value)}
  placeholder={searchPlaceholder}
  aria-label="Từ khóa tìm kiếm"
/>
<AndroidPillButton type="submit" variant="primary" aria-label="Tìm kiếm">
  {searchButtonLabel}
</AndroidPillButton>
```

- [ ] **Step 4: Add a failing settings regression assertion**

In the existing Settings test, select an Android runtime and assert preference options carry `cp-android-preference-pill`, while desktop tab/content behavior remains unchanged.

- [ ] **Step 5: Add the settings contract hook**

Append `cp-android-preference-pill` to `PreferencePill`. The scoped stylesheet collapses the secondary description visually only on Android; desktop keeps the existing two-line card.

- [ ] **Step 6: Run focused page tests and commit**

Run: `pnpm test -- src/components/AndroidDiscoveryShell.test.tsx src/pages/SettingsPage.test.tsx src/pages/SettingsPage.browse.test.tsx src/pages/SearchPage.android.test.tsx`

Expected: PASS.

Commit: `feat: migrate Android compact controls`

---

### Task 5: Cross-page Android regression and runtime verification

**Files:**
- Modify only if a regression is found: `src/features/android-design-system/android-design-system.css`
- Test existing: `src/pages/HomePage.android.test.tsx`
- Test existing: `src/pages/SearchPage.android.test.tsx`
- Test existing: `src/pages/MovieDetailPage.android.test.tsx`
- Test existing: `src/pages/AccountHubPage.test.tsx`
- Test existing: `src/pages/SettingsPage.test.tsx`
- Test existing: `src/components/Header.android.test.tsx`

**Interfaces:**
- Consumes: route scope, tokens, CSS contract, and primitives from Tasks 1-4.
- Produces: verified Android-only visual behavior without player or desktop regressions.

- [ ] **Step 1: Run the Android page regression set**

Run: `pnpm test -- src/AppShell.test.tsx src/components/Header.android.test.tsx src/pages/HomePage.android.test.tsx src/pages/SearchPage.android.test.tsx src/pages/MovieDetailPage.android.test.tsx src/pages/AccountHubPage.test.tsx src/pages/SettingsPage.test.tsx src/pages/SettingsPage.browse.test.tsx`

Expected: PASS.

- [ ] **Step 2: Run repository static verification**

Run: `pnpm run typecheck`

Run: `pnpm run lint`

Run: `pnpm run vite:build`

Expected: PASS.

- [ ] **Step 3: Run the full test suite**

Run: `pnpm test`

Expected: PASS, or report any pre-existing unrelated failure with an isolated rerun and no unrelated fix.

- [ ] **Step 4: Verify the real Android WebView when a USB device is available**

Use `pnpm run android:fast`, then adb/WebView inspection on Home, Search, one Movie Detail page, Account, and Settings. Confirm computed control font sizes, `border-radius`, `white-space`, horizontal overflow, primary coral color, selected green color, and absence of `cp-app-shell--android-design` on `/player`.

- [ ] **Step 5: Review scope and commit**

Run GitNexus `detect_changes({scope: "staged"})`. Confirm only expected Android UI symbols and flows are affected.

Commit any final CSS adjustment as: `fix: polish Android compact controls`

- [ ] **Step 6: Push completed feature**

Show the current branch, target remote/upstream, and ahead count. Push only the focused completed commits without force.
