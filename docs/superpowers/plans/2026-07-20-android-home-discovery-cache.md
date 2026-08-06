# Android Home And Discovery Cache Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separate search from schedule inside the shared Android Home card and eliminate Explore poster-list flashing after tab remounts.

**Architecture:** Reorder only the Android Home JSX and add a decorative divider. Extend CatalogPage's existing runtime snapshot cache to include keyword requests and hydrate React state synchronously from the active cache key before the first render.

**Tech Stack:** React 18, TypeScript, React Router, Vitest, Testing Library, Vite, GitHub Actions.

## Global Constraints

- Preserve desktop Home behavior.
- Preserve the existing 20-minute catalog cache TTL.
- Do not add an offline image store or dependency.
- Include every changed and untracked repository file in the PR as explicitly requested.
- Release from merged `main` with `bump=patch`.

---

### Task 1: Android Home Search And Schedule Order

**Files:**
- Modify: `src/pages/HomePage.tsx:489-515`
- Test: `src/pages/HomePage.android.test.tsx`

**Interfaces:**
- Consumes: existing `onSearch`, `SEARCH_SHORTCUTS`, and `PersonalScheduleSection` props.
- Produces: one Android card ordered search -> divider -> schedule.

- [ ] **Step 1: Add a failing Android Home assertion**

Render `HomePage`, locate the search input and `Lịch chiếu của bạn` heading, and assert the search element precedes the heading. Assert a decorative element with `data-testid="android-home-search-schedule-divider"` exists.

- [ ] **Step 2: Verify RED**

Run: `pnpm test -- --run src/pages/HomePage.android.test.tsx`

Expected: FAIL because schedule currently precedes search and no divider exists.

- [ ] **Step 3: Reorder the Android card**

Move `PersonalScheduleSection` below the search shortcut row and insert:

```tsx
<div
  data-testid="android-home-search-schedule-divider"
  className="my-5 border-t border-white/10"
  aria-hidden="true"
/>
```

- [ ] **Step 4: Verify GREEN**

Run: `pnpm test -- --run src/pages/HomePage.android.test.tsx`

Expected: all tests pass.

### Task 2: Synchronous Explore Snapshot Hydration

**Files:**
- Modify: `src/pages/CatalogPage.tsx:30-305`
- Test: `src/pages/CatalogPage.android.test.tsx`

**Interfaces:**
- Consumes: `readRuntimeCache`, `writeRuntimeCache`, active filters, page, source key, and keyword.
- Produces: stable cache key and cached `{ items: Movie[]; totalPages: number }` snapshot used before first render.

- [ ] **Step 1: Add failing cache-remount tests**

Add tests proving that a cached catalog snapshot renders poster cards without a loading skeleton on mount, and that a repeated Android keyword request is served from cache without a second `searchMovies` call.

- [ ] **Step 2: Verify RED**

Run: `pnpm test -- --run src/pages/CatalogPage.android.test.tsx`

Expected: FAIL because initial state is empty and keyword results bypass the runtime cache.

- [ ] **Step 3: Build one discovery request key**

Extend the current cache key with `keyword.trim().toLocaleLowerCase("vi-VN") || "browse"`, while retaining source, list type, page, sort, year, country, and category.

- [ ] **Step 4: Hydrate initial state synchronously**

Read the active snapshot before declaring `movies`, `loading`, and `totalPages`; initialize them from the snapshot when present. In the loading effect, check the same key before setting loading or calling the network.

- [ ] **Step 5: Cache keyword results**

After `filterAndroidDiscoverySearchResults`, write `{ items: filtered.items, totalPages: filtered.totalPages }` using the same key.

- [ ] **Step 6: Verify GREEN**

Run: `pnpm test -- --run src/pages/CatalogPage.android.test.tsx`

Expected: all tests pass and the repeated keyword request count remains one.

### Task 3: Full Verification And Publication

**Files:**
- Include: every modified and untracked file reported by `git status --short`.

- [ ] **Step 1: Run verification**

Run:

```powershell
pnpm test -- --run
pnpm run typecheck
pnpm run lint
pnpm run vite:build
```

Expected: all commands exit `0`.

- [ ] **Step 2: Review impact and scope**

Run GitNexus `detect_changes(scope="compare", base_ref="main")`, `git diff --check`, and review `git status --short`.

- [ ] **Step 3: Commit all changes by responsibility**

Create focused commits for Home/cache implementation and pre-existing repository metadata or documentation changes. Do not omit any changed/untracked file.

- [ ] **Step 4: Push and merge PR**

Push `agent/android-home-discovery-cache`, open a ready PR to `main`, wait for required checks, and merge without force operations.

- [ ] **Step 5: Dispatch and monitor release**

Dispatch `.github/workflows/release.yml` from `main` with `bump=patch`. Monitor the run through tag creation, desktop build, Android build, release creation, mirror, and notification jobs until the workflow completes.
