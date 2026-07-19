# Android Home And Discovery Cache Design

## Scope

Improve two Android-only flows without changing desktop layout:

- Keep search and personal schedule inside one Home card, with search first and a clear divider before the schedule.
- Restore the Explore catalog immediately from the existing runtime cache when the route remounts, including keyword-search results, so poster cards do not flash through an empty/loading state after tab switches.

After verification, publish every modified or untracked repository file through a pull request, merge it into `main`, and dispatch the `Release` workflow with a `patch` version bump.

## Android Home Layout

The Android compact branch keeps one `cp-detail-section` card. Its content order is:

1. `Tìm nhanh` eyebrow, title, search form, and shortcut chips.
2. A full-width subdued divider with vertical spacing.
3. `PersonalScheduleSection` with its existing loading, error, empty, and populated states.

The desktop Home branch remains unchanged. The divider is decorative and must not add an accessibility stop.

## Explore Cache Behavior

The current catalog response cache remains the source of truth. A stable discovery cache key includes source, list type, page, filters, and normalized keyword. Browse and keyword-search responses use the same snapshot shape: `{ items, totalPages }`.

When `CatalogPage` mounts, it synchronously reads the snapshot for the active request key before the first render. Cached movies and pagination become initial React state, and loading starts as `false`. When the request key changes while mounted, the effect checks the cache before enabling loading. On a miss, it fetches normally and writes the resulting snapshot.

Poster URLs and fallback behavior remain unchanged. Once the movie list is present on the first render, Android WebView can reuse its normal memory/disk HTTP image cache without recreating the list through a skeleton state.

## Error And Freshness Policy

- Keep the existing 20-minute TTL.
- Cache hits return immediately without a background refresh.
- Cache misses retain current error handling.
- Keyword results are cached by normalized keyword plus active filters and page.
- No offline blob store, service worker, or native file cache is introduced.

## Tests And Delivery

- Android Home test verifies search precedes schedule and the divider exists.
- Catalog tests verify synchronous cache hydration on remount and keyword-result caching.
- Run focused tests, full Vitest, typecheck, lint, and Vite build.
- Run GitNexus impact analysis before symbol edits and `detect_changes` before commits.
- Include all repository changes in focused commits, including changes created outside this session as explicitly requested.
- Push the feature branch, open and merge a PR into `main`, dispatch `Release` with `bump=patch`, and monitor all jobs to completion.
