# PhimAPI Contract Alignment and Feature Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Align CyPhim with live PhimAPI contracts and ship accurate search, exact identifier lookup, rich movie metadata, language/year discovery, Home latest movies, and image fallback.

**Architecture:** Move PhimAPI HTTP, parsing, catalog, detail, and search responsibilities out of the 1,249-line legacy API module into focused service files. Keep base movie types provider-neutral, let pages consume normalized models only, and put new UI state in focused hooks/components instead of growing the existing oversized pages.

**Tech Stack:** React 18, TypeScript 5.6, Vite 8, Vitest 4, React Testing Library, native `fetch`, `URL`, and `URLSearchParams`.

**Spec:** `docs/superpowers/specs/2026-09-05-phimapi-contract-and-features-design.md`

## Global Constraints

- Use pnpm only; add no dependency or lockfile.
- PhimAPI remains the only catalog/detail/playback provider; TMDB remains ranking/discover enrichment.
- Preserve `movieSlug + episodeKey` identity and cloud-authoritative signed-in history behavior.
- Do not persist catalog/search snapshots.
- Keep every new source file below 500 lines, every function at or below 40 lines unless sequential splitting would reduce clarity, and every non-barrel file at or below 7 exports.
- Preserve existing changes in `AGENTS.md`, `CLAUDE.md`, and `src-tauri/src/android_updater.rs` and exclude them from every commit.
- Run CodeGraph impact before editing each existing symbol and CodeGraph affected/change analysis before every implementation commit.
- Follow test-first RED/GREEN for every behavior change.

---

### Task 1: Establish focused PhimAPI module boundaries

**Files:**
- Create: `src/types/phimapi.ts`
- Create: `src/services/phimapi/http.ts`
- Create: `src/services/phimapi/parsers.ts`
- Create: `src/services/phimapi/catalog.ts`
- Create: `src/services/phimapi/detail.ts`
- Create: `src/services/phimapi/search.ts`
- Create: `src/services/phimapi/module-contract.test.ts`
- Modify: `src/services/api.ts`
- Modify: active imports reported by `rg -l 'services/api|./api' src`

**Interfaces:**
- Produces `CatalogListType`, `CatalogSortField`, `CatalogSortType`, `CatalogLanguage`, `CatalogBrowseFilters`, and `TaxonomyOption` from `src/types/phimapi.ts`.
- Produces `requestPhimApi<T>(path: string): Promise<T>` from `http.ts`.
- Produces catalog/detail/search functions from their named service modules without a new broad barrel.
- Preserves existing runtime behavior during this structural task.

- [ ] **Step 1: Run impact analysis for the legacy service exports**

Run:

```powershell
codegraph impact requestPhimApi --path . --depth 3 --json
codegraph impact searchMovies --path . --depth 3 --json
codegraph impact getMovieDetail --path . --depth 3 --json
```

Expected: callers and tests for catalog, search, movie detail, player hydration, cloud enrichment, and episode notification are listed; any high-risk paths are recorded before edits.

- [ ] **Step 2: Write the failing module contract test**

Add imports and a compile/runtime assertion before the modules exist:

```ts
import { describe, expect, it } from "vitest";
import type { CatalogBrowseFilters } from "../../types/phimapi";
import { getCatalogMovies } from "./catalog";
import { getMovieDetail } from "./detail";
import { searchMovies } from "./search";

describe("PhimAPI module boundaries", () => {
  it("exposes focused catalog, detail, and search entry points", () => {
    const filters: CatalogBrowseFilters = { language: "vietsub" };
    expect(filters.language).toBe("vietsub");
    expect(typeof getCatalogMovies).toBe("function");
    expect(typeof getMovieDetail).toBe("function");
    expect(typeof searchMovies).toBe("function");
  });
});
```

- [ ] **Step 3: Run the contract test and verify RED**

Run: `pnpm test -- src/services/phimapi/module-contract.test.ts`

Expected: FAIL because the focused modules do not exist.

- [ ] **Step 4: Move existing code without behavior changes**

Create the types with these exact public shapes:

```ts
export type CatalogListType = "phim-moi-cap-nhat" | "phim-bo" | "phim-le" | "hoat-hinh" | "tv-shows" | "subteam";
export type CatalogSortField = "modified.time" | "_id" | "year";
export type CatalogSortType = "asc" | "desc";
export type CatalogLanguage = "vietsub" | "thuyet-minh" | "long-tieng";
export interface CatalogBrowseFilters {
  sortField?: CatalogSortField;
  sortType?: CatalogSortType;
  year?: number | string;
  country?: string;
  category?: string;
  language?: CatalogLanguage;
}
export interface TaxonomyOption { name: string; slug: string; }
```

Move the current PhimAPI implementations to the named modules, keep private helpers private, update active imports to their owning modules, and leave TMDB ranking/gallery code in `api.ts` for the later focused extraction only if that file is below 500 lines after this move.

- [ ] **Step 5: Run focused compatibility tests and verify GREEN**

Run:

```powershell
pnpm test -- src/services/phimapi/module-contract.test.ts src/services/phimapi-provider-contract.test.ts src/services/api-search.test.ts src/services/api-actor-search.test.ts
pnpm run typecheck
```

Expected: all selected tests pass and TypeScript reports no errors.

- [ ] **Step 6: Analyze and commit the structural change**

Run:

```powershell
codegraph sync .
codegraph affected src/services/api.ts src/services/phimapi/http.ts src/services/phimapi/parsers.ts src/services/phimapi/catalog.ts src/services/phimapi/detail.ts src/services/phimapi/search.ts --path .
git status --short
git add -- src/types/phimapi.ts src/services/phimapi src/services/api.ts src
git diff --cached
git commit -m "refactor: split PhimAPI service responsibilities"
```

Before committing, unstage the protected user files if any broad path staged them and confirm the staged diff contains only Task 1 files.

---

### Task 2: Normalize live list and detail payload fields

**Files:**
- Modify: `src/types/movie.ts`
- Modify: `src/services/phimapi/parsers.ts`
- Create: `src/services/phimapi/parsers.test.ts`
- Modify: `src/lib/android-discovery-search.ts`
- Modify: `src/lib/android-discovery-search.test.ts`

**Interfaces:**
- Consumes `parsePhimApiList` and `parsePhimApiDetail` from Task 1.
- Produces `MovieType = "single" | "series" | "hoathinh" | "tvshows"` and normalized movie metadata.
- Produces provider-type-first discovery classification while retaining legacy fallback.

- [ ] **Step 1: Run impact analysis for parsers and classification**

Run:

```powershell
codegraph impact parsePhimApiList --path . --depth 3 --json
codegraph impact parsePhimApiDetail --path . --depth 3 --json
codegraph impact filterAndroidDiscoverySearchResults --path . --depth 3 --json
```

Expected: all list/detail consumers and Android discovery tests are visible.

- [ ] **Step 2: Write failing parser tests from live response shapes**

Add separate tests asserting:

```ts
expect(movie).toMatchObject({
  _id: "movie-id",
  type: "hoathinh",
  status: "completed",
  total_episodes: 10,
  alternative_names: ["Alternate"],
  trailer_url: "https://www.youtube.com/watch?v=abc",
  view: 0,
  chieurap: false,
  tmdb: { id: "123", vote_average: 0, vote_count: 0 },
});
expect(detail.episodes[0].items?.[0].filename).toBe("Episode filename");
```

Use one legacy fixture with top-level `movie`/`episodes` and one v1 fixture with `data.item.episodes`. Add a discovery test proving `{ type: "hoathinh", category: [] }` matches `hoat-hinh` and `{ type: "single", episode_current: "Tập 1" }` matches `phim-le`.

- [ ] **Step 3: Run parser/classification tests and verify RED**

Run: `pnpm test -- src/services/phimapi/parsers.test.ts src/lib/android-discovery-search.test.ts`

Expected: FAIL because the fields are dropped and type detection ignores `movie.type`.

- [ ] **Step 4: Add the minimal normalized model and mappings**

Add to `Movie`:

```ts
export type MovieType = "single" | "series" | "hoathinh" | "tvshows";

type?: MovieType;
status?: string;
alternative_names?: string[];
trailer_url?: string;
view?: number;
chieurap?: boolean;
```

Map `_id`, `type`, `status`, `episode_total -> total_episodes`, `alternative_names`, `trailer_url`, numeric `view`, and boolean `chieurap` in both list and detail parsing. Preserve `filename` in `normalizeEpisodes`, and replace truthy score checks with explicit string/number presence checks so zero is retained.

Update movie classification to check `movie.type` before the legacy heuristic:

```ts
if (movie.type === "hoathinh") return listType === "hoat-hinh";
if (movie.type === "single") return listType === "phim-le";
if (movie.type === "series") return listType === "phim-bo";
if (movie.type === "tvshows") return listType === "tv-shows";
```

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `pnpm test -- src/services/phimapi/parsers.test.ts src/lib/android-discovery-search.test.ts src/services/phimapi-provider-contract.test.ts`

Expected: all selected tests pass.

- [ ] **Step 6: Analyze and commit normalized contracts**

Run CodeGraph sync/affected for the four changed source files, inspect the staged diff, and commit:

```powershell
git commit -m "fix: align movie parsing with PhimAPI payloads"
```

---

### Task 3: Validate every PhimAPI response envelope

**Files:**
- Modify: `src/services/phimapi/http.ts`
- Create: `src/services/phimapi/http.test.ts`

**Interfaces:**
- Consumes native `fetch` only.
- Produces `requestPhimApi<T>` that rejects HTTP, HTML, invalid JSON, legacy failure status, and auxiliary failure status consistently.

- [ ] **Step 1: Run impact analysis**

Run: `codegraph impact requestPhimApi --path . --depth 3 --json`

Expected: all catalog, detail, search, and metadata consumers are listed.

- [ ] **Step 2: Write failing envelope tests**

Add table-driven cases for:

```ts
[
  { body: { status: false, msg: "hmmm!" }, code: "phimapi-status-error" },
  { body: { status: "error" }, code: "phimapi-status-error" },
  { body: { success: false, status_code: 404 }, code: "phimapi-status-error" },
]
```

Also assert a `{ success: true, data: {} }` response resolves and malformed JSON rejects with a typed `phimapi-json-response` error.

- [ ] **Step 3: Run HTTP tests and verify RED**

Run: `pnpm test -- src/services/phimapi/http.test.ts`

Expected: auxiliary failure and invalid JSON cases fail with the current behavior.

- [ ] **Step 4: Implement minimal envelope validation**

After JSON parsing, reject when:

```ts
data.status === false || data.status === "error" || data.success === false
```

Wrap `JSON.parse` failure in `CyphimRuntimeError` with code `phimapi-json-response`; retain the existing HTTP and HTML error codes and base fallback behavior.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `pnpm test -- src/services/phimapi/http.test.ts src/services/phimapi-provider-contract.test.ts`

Expected: all selected tests pass.

- [ ] **Step 6: Analyze and commit envelope validation**

Run CodeGraph sync/affected, inspect staged files, and commit:

```powershell
git commit -m "fix: validate PhimAPI response envelopes"
```

---

### Task 4: Add accurate paginated server-side search and discovery filters

**Files:**
- Modify: `src/services/phimapi/catalog.ts`
- Modify: `src/services/phimapi/search.ts`
- Create: `src/services/phimapi/catalog.test.ts`
- Create: `src/pages/catalog/useCatalogMovies.ts`
- Create: `src/pages/catalog/useCatalogMovies.test.tsx`
- Modify: `src/pages/CatalogPage.tsx`
- Create: `src/pages/search/useMovieSearch.ts`
- Create: `src/pages/search/useMovieSearch.test.tsx`
- Modify: `src/pages/SearchPage.tsx`

**Interfaces:**
- Produces `searchMoviePage(keyword: string, page: number, filters?: CatalogBrowseFilters & { limit?: number }): Promise<PaginatedResponse<Movie>>`.
- Keeps `searchMovies(keyword: string): Promise<Movie[]>` for actor/keyword compatibility, backed by a single primary `limit=64` request plus actor enrichment.
- Produces UI hooks that cancel stale requests and expose `{ movies, loading, error, totalPages }`.

- [ ] **Step 1: Run impact analysis for search and both pages**

Run:

```powershell
codegraph impact searchMovies --path . --depth 3 --json
codegraph impact CatalogPage --path . --depth 3 --json
codegraph impact SearchPage --path . --depth 3 --json
```

Expected: 13 search callers and the catalog/search route tests are visible; treat this as a high blast-radius change.

- [ ] **Step 2: Write failing query and pagination tests**

Call:

```ts
await searchMoviePage("ma", 3, {
  category: "kinh-di",
  country: "han-quoc",
  year: "2014,2024",
  sortField: "year",
  sortType: "asc",
  language: "vietsub",
  limit: 64,
});
```

Assert the request contains exactly `keyword=ma`, `page=3`, `category=kinh-di`, `country=han-quoc`, `year=2014%2C2024`, `sort_field=year`, `sort_type=asc`, `sort_lang=vietsub`, and `limit=64`. Assert a fixture with 130 items and page size 64 normalizes to three pages.

Add hook tests proving a filtered keyword search forwards all filters, uses server `totalPages`, and ignores an older request that resolves after a newer request.

- [ ] **Step 3: Run search tests and verify RED**

Run:

```powershell
pnpm test -- src/services/phimapi/catalog.test.ts src/pages/catalog/useCatalogMovies.test.tsx src/pages/search/useMovieSearch.test.tsx
```

Expected: FAIL because `searchMoviePage` and the hooks do not exist.

- [ ] **Step 4: Implement the server-side search path**

Build parameters with `URLSearchParams`, clamping `limit` to `1..64`. `CatalogPage` delegates its fetch effect to `useCatalogMovies`, and `SearchPage` delegates its desktop fetch effect to `useMovieSearch`. Remove keyword-mode use of `filterAndroidDiscoverySearchResults(..., { ignoreBrowseFilters: true })`; preserve that pure helper only for explicitly local stored-result use.

Use the requested `page` from URL state and the normalized server pagination. Keep actor-name enrichment in `searchMovies`, but make the primary title request one `limit=64` call before any variants.

- [ ] **Step 5: Run focused search/UI tests and verify GREEN**

Run:

```powershell
pnpm test -- src/services/phimapi/catalog.test.ts src/pages/catalog/useCatalogMovies.test.tsx src/pages/search/useMovieSearch.test.tsx src/pages/CatalogPage.android.test.tsx src/pages/SearchPage.android.test.tsx src/services/api-search.test.ts
pnpm run typecheck
```

Expected: all selected tests pass and no TypeScript errors remain.

- [ ] **Step 6: Analyze and commit server-side search**

Run CodeGraph sync/affected, inspect the staged diff, and commit:

```powershell
git commit -m "fix: apply PhimAPI search filters server-side"
```

---

### Task 5: Resolve TMDB and IMDb identifiers directly

**Files:**
- Modify: `src/services/phimapi/detail.ts`
- Modify: `src/services/phimapi/search.ts`
- Create: `src/services/phimapi/detail.test.ts`
- Modify: `src/services/api-actor-search.test.ts`
- Create: `src/services/playable-movie.ts`
- Create: `src/services/playable-movie.test.ts`

**Interfaces:**
- Produces `getMovieDetailById(id: string)`, `getMovieDetailByTmdb(type: "movie" | "tv", id: string | number)`, and `getMovieDetailByImdb(id: string)`.
- Produces `resolveTmdbMovieHref(movie: Pick<TmdbMovie, "id" | "media_type" | "title" | "name" | "original_title" | "original_name">): Promise<string>`.
- `resolveTmdbMovieHref` returns `/phim/{slug}` on exact match and `/tim-kiem?keyword={title}` on lookup failure.

- [ ] **Step 1: Run impact analysis for actor search and navigation consumers**

Run:

```powershell
codegraph impact searchActorRelatedMovies --path . --depth 3 --json
codegraph impact RankingPage --path . --depth 3 --json
codegraph impact HomePage --path . --depth 3 --json
```

Expected: actor search tests and both TMDB navigation pages are listed.

- [ ] **Step 2: Write failing exact-lookup tests**

Assert URL paths:

```ts
await getMovieDetailById("movie-id");       // /phim/id/movie-id
await getMovieDetailByTmdb("tv", 289219);  // /tmdb/tv/289219
await getMovieDetailByImdb("tt36594331");   // /imdb/title/tt36594331
```

For `resolveTmdbMovieHref`, assert exact lookup returns `/phim/exact-slug`; rejected lookup returns `/tim-kiem?keyword=Encoded%20Title`. Update actor search fixtures so a TMDB credit resolves by ID without calling `/v1/api/tim-kiem` for that credit.

- [ ] **Step 3: Run exact-lookup tests and verify RED**

Run: `pnpm test -- src/services/phimapi/detail.test.ts src/services/playable-movie.test.ts src/services/api-actor-search.test.ts`

Expected: FAIL because the exact lookup functions and direct-credit behavior are absent.

- [ ] **Step 4: Implement exact lookup and fallback**

Share one private `getDetail(path)` parser path across slug, ID, TMDB, and IMDb functions. In actor enrichment, use `credit.media_type` plus `credit.id`; retain the existing title/year matcher only when exact lookup yields no detail. Implement `resolveTmdbMovieHref` with the same title fallback currently used by Home and Ranking.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `pnpm test -- src/services/phimapi/detail.test.ts src/services/playable-movie.test.ts src/services/api-actor-search.test.ts src/services/api-search.test.ts`

Expected: all selected tests pass and exact-match fixtures make fewer search calls.

- [ ] **Step 6: Analyze and commit exact identifier lookup**

Run CodeGraph sync/affected, inspect staged files, and commit:

```powershell
git commit -m "feat: resolve playable movies by external ID"
```

---

### Task 6: Add optional images, people, and keyword metadata

**Files:**
- Modify: `src/types/phimapi.ts`
- Modify: `src/services/phimapi/parsers.ts`
- Modify: `src/services/phimapi/detail.ts`
- Modify: `src/services/phimapi/parsers.test.ts`
- Modify: `src/services/phimapi/detail.test.ts`
- Create: `src/services/movie-gallery.ts`
- Create: `src/services/movie-gallery.test.ts`

**Interfaces:**
- Produces `MoviePerson`, `MovieKeyword`, and `PhimApiMovieImage` types.
- Produces `getMoviePeople(slug)`, `getMovieKeywords(slug)`, and `getMovieImages(slug)`.
- Produces gallery behavior that returns successful TMDB images first, then PhimAPI images, then poster/thumb fallback.

- [ ] **Step 1: Run impact analysis for the current gallery**

Run: `codegraph impact getMovieGallery --path . --depth 3 --json`

Expected: Home gallery callers, cache code, and gallery tests are listed.

- [ ] **Step 2: Write failing auxiliary parser and fallback tests**

Use live-shaped fixtures and assert:

```ts
expect(people[0]).toMatchObject({ name: "Dave Filoni", department: "Writing", profileUrl: "https://image.tmdb.org/t/p/w185/profile.jpg" });
expect(keywords[0]).toEqual({ name: "crime boss", nameVn: "crime boss" });
expect(images[0]).toMatchObject({ type: "backdrop", url: "https://image.tmdb.org/t/p/w1280/backdrop.jpg" });
```

Add gallery tests proving no PhimAPI request occurs when TMDB returns useful images, PhimAPI is used when TMDB rejects or returns none, and poster/thumb remains the final fallback.

- [ ] **Step 3: Run metadata/gallery tests and verify RED**

Run: `pnpm test -- src/services/phimapi/parsers.test.ts src/services/phimapi/detail.test.ts src/services/movie-gallery.test.ts`

Expected: FAIL because auxiliary parsers/endpoints and fallback are absent.

- [ ] **Step 4: Implement normalized optional metadata**

Construct URLs only from the response-provided `image_sizes` and `profile_sizes` bases. Deduplicate gallery URLs, retain the existing 24-hour cache key behavior, and call PhimAPI only after TMDB cannot provide a gallery. Treat empty arrays as successful empty metadata and let callers decide their UI fallback.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `pnpm test -- src/services/phimapi/parsers.test.ts src/services/phimapi/detail.test.ts src/services/movie-gallery.test.ts src/pages/HomePage.android.test.tsx`

Expected: all selected tests pass and existing Home gallery behavior remains covered.

- [ ] **Step 6: Analyze and commit metadata services**

Run CodeGraph sync/affected, inspect staged files, and commit:

```powershell
git commit -m "feat: add PhimAPI movie metadata fallbacks"
```

---

### Task 7: Render trailer, people profiles, and real keywords

**Files:**
- Create: `src/pages/movie-detail/useMovieMetadata.ts`
- Create: `src/pages/movie-detail/useMovieMetadata.test.tsx`
- Create: `src/pages/movie-detail/MovieMetadataSections.tsx`
- Create: `src/pages/movie-detail/MovieMetadataSections.test.tsx`
- Modify: `src/pages/MovieDetailPage.tsx`
- Modify: existing external-link utility selected by CodeGraph exploration
- Modify: `src/pages/MovieDetailPage.android.test.tsx`

**Interfaces:**
- `useMovieMetadata(slug: string)` returns `{ people, keywords, loading }` and converts request failures to empty arrays.
- `MovieMetadataSections` receives normalized people/keywords plus text-actor and generated-keyword fallbacks.
- Trailer action renders only for a valid `http:` or `https:` URL.

- [ ] **Step 1: Explore and analyze the existing external-link and detail paths**

Run:

```powershell
codegraph explore "existing shared external URL opener used by React UI"
codegraph impact MovieDetailPage --path . --depth 3 --json
```

Expected: select one existing browser/Tauri-safe opener and list detail route tests before editing.

- [ ] **Step 2: Write failing hook/component/page tests**

Test that metadata requests start after a non-empty slug, settle independently, and failures preserve fallback actors/keywords. Render a movie with a valid trailer and assert a `Xem trailer` control; render `javascript:alert(1)` and assert no trailer control. Render people with `profileUrl`/`character` and assert the image alt text and role. Assert API keywords replace generated chips when present.

- [ ] **Step 3: Run detail UI tests and verify RED**

Run:

```powershell
pnpm test -- src/pages/movie-detail/useMovieMetadata.test.tsx src/pages/movie-detail/MovieMetadataSections.test.tsx src/pages/MovieDetailPage.android.test.tsx
```

Expected: FAIL because the hook/component and trailer behavior do not exist.

- [ ] **Step 4: Implement focused detail enrichment UI**

Load people and keywords concurrently with `Promise.allSettled` inside the hook. Keep base detail and episodes independent. Extract the existing actor and keyword markup from `MovieDetailPage` into `MovieMetadataSections`, using API arrays when non-empty and existing text/generated arrays otherwise. Validate the trailer with `new URL()` plus an explicit protocol allowlist before calling the existing external opener.

- [ ] **Step 5: Run focused detail tests and verify GREEN**

Run:

```powershell
pnpm test -- src/pages/movie-detail/useMovieMetadata.test.tsx src/pages/movie-detail/MovieMetadataSections.test.tsx src/pages/MovieDetailPage.android.test.tsx src/services/episode-notifier.test.ts
pnpm run typecheck
```

Expected: all selected tests pass; episode notification remains unaffected.

- [ ] **Step 6: Analyze and commit detail UI**

Run CodeGraph sync/affected, inspect staged files, and commit:

```powershell
git commit -m "feat: enrich movie details from PhimAPI"
```

---

### Task 8: Expose language, release years, Home latest, and exact TMDB navigation

**Files:**
- Modify: `src/services/phimapi/catalog.ts`
- Modify: `src/services/phimapi/catalog.test.ts`
- Create: `src/pages/catalog/useReleaseYears.ts`
- Create: `src/pages/catalog/useReleaseYears.test.tsx`
- Modify: `src/pages/catalog/AndroidBrowseControlCard.tsx`
- Modify: `src/pages/CatalogPage.tsx`
- Modify: `src/pages/CatalogPage.android.test.tsx`
- Create: `src/pages/home/HomeLatestSection.tsx`
- Create: `src/pages/home/HomeLatestSection.test.tsx`
- Modify: `src/pages/HomePage.tsx`
- Modify: `src/pages/HomePage.android.test.tsx`
- Modify: `src/pages/RankingPage.tsx`
- Modify: `src/pages/RankingPage.android.test.tsx`

**Interfaces:**
- Produces `getReleaseYears(): Promise<number[]>` and `getHomeLatestMovies(): Promise<Movie[]>` using `/nam-phat-hanh` and `/v1/api/home`.
- `useReleaseYears` returns API years or the existing current-year-to-2000 fallback.
- `HomeLatestSection` owns its loading/empty/error state and receives a display limit.
- Home and Ranking use `resolveTmdbMovieHref` from Task 5.

- [ ] **Step 1: Run impact analysis for catalog, Home, and Ranking**

Run:

```powershell
codegraph impact getCatalogMovies --path . --depth 3 --json
codegraph impact HomePage --path . --depth 3 --json
codegraph impact RankingPage --path . --depth 3 --json
```

Expected: settings/catalog tests plus route-level Home and Ranking tests are listed.

- [ ] **Step 2: Write failing service and UI tests**

Assert `/nam-phat-hanh` maps `[{ year: 2026 }, { year: 1911 }]` to `[2026, 1911]`. Assert `useReleaseYears` returns generated years after rejection. Assert language selection adds `sort_lang=thuyet-minh` while clearing it removes the parameter.

For Home, assert `/v1/api/home` movies render through `HomeLatestSection` and a failure shows only a section-level message. For Home and Ranking TMDB cards, assert a successful resolver navigates to `/phim/exact-slug` and a rejected resolver navigates to the encoded search fallback.

- [ ] **Step 3: Run catalog/Home/Ranking tests and verify RED**

Run:

```powershell
pnpm test -- src/services/phimapi/catalog.test.ts src/pages/catalog/useReleaseYears.test.tsx src/pages/home/HomeLatestSection.test.tsx src/pages/CatalogPage.android.test.tsx src/pages/HomePage.android.test.tsx src/pages/RankingPage.android.test.tsx
```

Expected: FAIL because years, language controls, latest section, and exact navigation are absent.

- [ ] **Step 4: Implement the minimal UI integrations**

Add language to catalog URL/session state and to both desktop and Android filter controls with values `vietsub`, `thuyet-minh`, and `long-tieng`. Replace hard-coded year option rendering with `useReleaseYears` output. Add `HomeLatestSection` without catalog persistence and limit it with `homePreviewLimit`. Replace title-only navigation handlers in Home and Ranking with awaited `resolveTmdbMovieHref` navigation while keeping buttons usable during lookup.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run:

```powershell
pnpm test -- src/services/phimapi/catalog.test.ts src/pages/catalog/useReleaseYears.test.tsx src/pages/home/HomeLatestSection.test.tsx src/pages/CatalogPage.android.test.tsx src/pages/HomePage.android.test.tsx src/pages/RankingPage.android.test.tsx
pnpm run typecheck
```

Expected: all selected tests pass and TypeScript reports no errors.

- [ ] **Step 6: Analyze and commit discovery/Home integrations**

Run CodeGraph sync/affected, inspect staged files, and commit:

```powershell
git commit -m "feat: expose PhimAPI discovery and home features"
```

---

### Task 9: Retire legacy API coupling and verify the complete goal

**Files:**
- Modify or delete: `src/services/api.ts`
- Create if required by export limits: `src/types/tmdb.ts`, `src/constants/tmdb.ts`, `src/services/tmdb-ranking.ts`
- Modify: active imports still reported by `rg -l 'services/api|./api' src`
- Modify: `src/services/phimapi-provider-contract.test.ts`
- Modify: `src/services/api-search.test.ts`
- Modify: `src/services/api-actor-search.test.ts`

**Interfaces:**
- Active source imports focused modules directly.
- No application source file introduced or expanded by this work exceeds repository size/export limits.
- Provider contract tests cover actual legacy, v1, and auxiliary envelopes rather than only reduced fixtures.

- [ ] **Step 1: Write the failing cleanup/contract assertions**

Add a provider contract case containing all live fields and auxiliary envelopes. Add a repository assertion in `module-contract.test.ts` that active files outside tests/docs no longer import the legacy `services/api` module:

```ts
expect(activeLegacyImports).toEqual([]);
```

The test enumerates `src/**/*.{ts,tsx}` with Node filesystem APIs, excluding `src/services/api.ts` itself and test files.

- [ ] **Step 2: Run cleanup tests and verify RED**

Run:

```powershell
pnpm test -- src/services/phimapi/module-contract.test.ts src/services/phimapi-provider-contract.test.ts
```

Expected: FAIL while legacy imports remain.

- [ ] **Step 3: Complete direct imports and focused TMDB extraction**

Move remaining TMDB types/constants/ranking functions only when needed to bring touched source files within limits. Import `decodeUnicode` directly from `services/text`, movie-image helpers from their owner, PhimAPI functions from `services/phimapi/*`, and TMDB functions from focused TMDB modules. Delete `api.ts` when no active caller remains; otherwise leave at most a narrow compatibility module within export limits.

- [ ] **Step 4: Run the full static and behavioral verification suite**

Run fresh commands and read complete output:

```powershell
pnpm run typecheck
pnpm test
pnpm run lint
pnpm run vite:build
```

Expected: every command exits 0 with zero test failures and zero lint errors.

- [ ] **Step 5: Verify live PhimAPI contracts without writing repository files**

Probe one current slug and assert the endpoint families remain reachable:

```powershell
$slug='chien-tranh-giua-cac-vi-sao-maul-chua-te-bong-toi'
$urls=@(
  "https://phimapi.com/phim/$slug",
  "https://phimapi.com/v1/api/phim/$slug/images",
  "https://phimapi.com/v1/api/phim/$slug/peoples",
  "https://phimapi.com/v1/api/phim/$slug/keywords",
  'https://phimapi.com/nam-phat-hanh',
  'https://phimapi.com/v1/api/tim-kiem?keyword=ma&limit=64&page=1'
)
$urls | ForEach-Object { curl.exe -fLsS --max-time 30 $_ | Out-Null; if ($LASTEXITCODE) { throw "Probe failed: $_" } }
```

Expected: all probes exit successfully.

- [ ] **Step 6: Perform final CodeGraph change analysis**

Run:

```powershell
codegraph sync .
codegraph affected --path .
codegraph explore "Review all current changes for PhimAPI contract alignment: list changed execution flows, affected callers, missing tests, and unresolved risks."
```

Expected: complete, non-truncated affected-test output and no untested high-risk PhimAPI flow. If output is truncated, query each changed service/page separately before proceeding.

- [ ] **Step 7: Audit requirements and create the final implementation commit**

Check every spec section against source and fresh test evidence. Then run:

```powershell
git branch --show-current
git status --short
git diff
$taskFiles = git diff --name-only | Where-Object { $_ -notin @('AGENTS.md', 'CLAUDE.md', 'src-tauri/src/android_updater.rs') }
git add -- $taskFiles
git diff --cached
git commit -m "test: cover live PhimAPI contracts"
```

Confirm `$taskFiles` contains only PhimAPI-related source/tests before running `git add`; never stage the protected user files.

- [ ] **Step 8: Push the complete implementation**

Run:

```powershell
git status --short
git rev-list --left-right --count '@{upstream}...HEAD'
git remote -v
git push
```

Expected: the current branch is ahead of its configured upstream only by the focused design/implementation commits, push succeeds without force, and protected user changes remain uncommitted.
