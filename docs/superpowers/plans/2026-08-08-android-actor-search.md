# Android Actor Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Android users tap a cast member in movie detail and see only films whose actor/cast metadata exactly matches that person.

**Architecture:** Keep Android discovery search and add optional `actor` URL filtering. A pure helper normalizes and compares actor metadata; `CatalogPage` applies it only to Android actor searches. `MovieDetailPage` renders Android-only cast links with `keyword` and `actor` query parameters.

**Tech Stack:** React, TypeScript, React Router, Vitest, Testing Library.

## Global Constraints

- Android-only UI; desktop detail UI and ordinary Android keyword searches stay unchanged.
- Normalize Unicode, whitespace, and case; require full-name equality.
- Never fall back to unrelated keyword results when `actor` is present.

---

### Task 1: Add exact actor metadata filtering

**Files:**
- Modify: `src/lib/android-discovery-search.ts`
- Create: `src/lib/android-discovery-search.test.ts`

**Interfaces:** Add `actor?: string` to `AndroidDiscoverySearchFilters`; `filterAndroidDiscoverySearchResults` returns exact matches when it is set.

- [ ] **Step 1: Write the failing test**

```ts
it("keeps only movies whose normalized actor metadata exactly matches the actor filter", () => {
  const result = filterAndroidDiscoverySearchResults([
    { slug: "one", name: "One", actor: ["Nguyễn Văn A"] },
    { slug: "two", name: "Two", casts: ["Nguyễn Văn An"] },
  ], { ...defaultFilters, actor: "  nguyễn   văn a " });
  expect(result.items.map((movie) => movie.slug)).toEqual(["one"]);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test src/lib/android-discovery-search.test.ts`

- [ ] **Step 3: Write minimal implementation**

```ts
function normalizePersonName(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("vi");
}
```

Collect `actor` and `casts`, compare normalized full names, and apply the predicate before pagination only when `filters.actor` is non-empty.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test src/lib/android-discovery-search.test.ts`

### Task 2: Wire URL filter and Android cast chips

**Files:**
- Modify: `src/pages/CatalogPage.tsx`
- Modify: `src/pages/MovieDetailPage.tsx`
- Modify: `src/pages/CatalogPage.android.test.tsx`
- Modify: existing movie-detail page test file

**Interfaces:** `/tim-kiem?keyword=<name>&actor=<name>` causes Android discovery to display exact actor matches. Android detail links actor chips to that URL.

- [ ] **Step 1: Write failing tests**

```tsx
expect(await screen.findByText("Exact actor movie")).toBeInTheDocument();
expect(screen.queryByText("Near-match actor movie")).not.toBeInTheDocument();
expect(screen.getByRole("link", { name: "Nguyễn Văn A" })).toHaveAttribute("href", expect.stringContaining("actor="));
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test src/pages/CatalogPage.android.test.tsx <detail-test-file>`

- [ ] **Step 3: Write minimal implementation**

Read `actor` from `searchParams`; include it in the Android filter and cache identity. In Android detail metadata, render the current normalized `actorList` as links to `/tim-kiem` with encoded `keyword` and `actor` parameters.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test src/pages/CatalogPage.android.test.tsx <detail-test-file>`

### Task 3: Verify and commit

**Files:** Verify only.

- [ ] **Step 1:** Run focused tests and `pnpm run typecheck`.
- [ ] **Step 2:** Run the repository graph change detector; confirm only actor search and detail UI flows changed.
- [ ] **Step 3:** Inspect `git diff --check` and commit only feature files with `feat: add Android actor search links`.
