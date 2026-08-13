# PhimAPI-Only Discovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove every active OPhim dependency, make PhimAPI the sole movie provider, and stop Discovery from persisting movie/search snapshots while retaining HTTP image caching.

**Architecture:** Replace the oversized mixed `services/api.ts` with focused provider-neutral catalog, search, detail, and TMDB modules, then update callers to import those modules directly. Move Discovery request state out of the 1,300-line page, delete persistent catalog/search/taxonomy caches and quick-browse warming, then remove obsolete configuration, scripts, copy, and fixtures.

**Tech Stack:** React 18, TypeScript 5.6, Vitest, Testing Library, Vite, PhimAPI HTTP API.

## Global Constraints

- PhimAPI is the only movie catalog, search, detail, taxonomy, and episode provider.
- Discovery must request current metadata on every route/filter/search change and must not persist movie arrays.
- Poster and thumbnail bytes remain cacheable through WebView/browser HTTP caching only.
- Preserve `movieSlug + episodeKey` playback/history identity.
- No touched non-generated file may exceed 500 lines; functions target 40 lines and files target 300 lines.
- Run GitNexus `impact({ target, direction: "upstream" })` before modifying every existing symbol; stop and warn before HIGH or CRITICAL edits.
- Run GitNexus `detect_changes({ scope: "compare", base_ref: "main" })` before every implementation commit.

---

### Task 1: Lock the PhimAPI-only contract with failing tests

**Files:**
- Modify: `src/services/api-search.test.ts`
- Modify: `src/services/api-actor-search.test.ts`
- Create: `src/services/phimapi-catalog.test.ts`

**Interfaces:**
- Consumes: existing public functions `getCatalogMovies`, `getMovieDetail`, `searchMovies`, `getCategoryMovies`, and `getTaxonomyOptions`.
- Produces: tests that reject any non-PhimAPI movie request and specify absolute image normalization.

- [ ] **Step 1: Run impact analysis for the public API symbols**

Run GitNexus upstream impact for `getCatalogMovies`, `getMovieDetail`, `searchMovies`, `getCategoryMovies`, and `getTaxonomyOptions`. Record direct callers and affected flows; warn before continuing if any result is HIGH or CRITICAL.

- [ ] **Step 2: Replace OPhim fixtures with a reusable PhimAPI response fixture**

Add a fixture shaped like the live PhimAPI `/v1/api/*` response:

```ts
export function createPhimApiListPayload(items: Array<Record<string, unknown>>) {
  return {
    status: "success",
    data: {
      APP_DOMAIN_CDN_IMAGE: "https://phimimg.com",
      items,
      params: { pagination: { totalItems: items.length, totalItemsPerPage: 24, currentPage: 1 } },
    },
  };
}
```

- [ ] **Step 3: Write failing provider-contract tests**

```ts
it("uses only PhimAPI for catalog and normalizes relative image paths", async () => {
  global.fetch = vi.fn(async (input) => {
    const url = new URL(String(input));
    expect(url.hostname).toBe("phimapi.com");
    expect(url.pathname).toBe("/v1/api/danh-sach/phim-bo");
    return jsonResponse(createPhimApiListPayload([
      { slug: "phim-moi", name: "Phim mới", poster_url: "uploads/movies/phim-moi.webp" },
    ]));
  }) as typeof fetch;

  const result = await getCatalogMovies("phim-bo", 1);

  expect(result.items?.[0]?.poster_url).toBe("https://phimimg.com/uploads/movies/phim-moi.webp");
});

it("does not call OPhim when PhimAPI fails", async () => {
  global.fetch = vi.fn(async (input) => {
    expect(new URL(String(input)).hostname).toBe("phimapi.com");
    throw new Error("phimapi unavailable");
  }) as typeof fetch;

  await expect(searchMovies("thử nghiệm")).rejects.toThrow();
});
```

Add equivalent assertions for detail, actor lookup, category, country, and taxonomy endpoints.

- [ ] **Step 4: Run the focused tests and verify RED**

Run: `pnpm test -- src/services/phimapi-catalog.test.ts src/services/api-search.test.ts src/services/api-actor-search.test.ts`

Expected: failures show current OPhim hosts/fallbacks or incorrect image bases, not fixture/setup errors.

---

### Task 2: Extract provider-neutral models and the PhimAPI catalog service

**Files:**
- Create: `src/types/catalog.ts`
- Create: `src/services/phimapi-client.ts`
- Create: `src/services/phimapi-parser.ts`
- Create: `src/services/catalog-browse.ts`
- Create: `src/services/catalog-search.ts`
- Create: `src/services/movie-detail-api.ts`
- Create: `src/services/tmdb-models.ts`
- Create: `src/services/tmdb-ranking.ts`
- Create: `src/services/tmdb-gallery.ts`
- Delete: `src/services/api.ts`
- Modify: `src/types/movie.ts`
- Delete: `src/services/movie-source-merge.ts`
- Delete: `src/services/movie-source-merge.test.ts`
- Modify: every direct importer returned by `rg -l 'services/api|from "\\./api"' src -g '*.ts' -g '*.tsx'`

**Interfaces:**
- Produces: `CatalogListType`, `CatalogSortField`, `CatalogSortType`, `CatalogBrowseFilters`, `TaxonomyOption`.
- Produces: existing browse functions from `catalog-browse.ts`, search functions from `catalog-search.ts`, and detail/poster functions from `movie-detail-api.ts`.
- Produces: focused TMDB model, ranking, and gallery modules with at most seven exports each.

- [ ] **Step 1: Run impact analysis before extraction**

Run upstream impact for `MovieSourceId`, `rankSearchResults`, `getPosterUrl`, `getTmdbRanking`, and `getMovieGallery`. Review every caller before moving exports.

- [ ] **Step 2: Add provider-neutral catalog types**

```ts
export type CatalogListType =
  | "phim-moi-cap-nhat" | "phim-bo" | "phim-le"
  | "hoat-hinh" | "tv-shows" | "subteam";
export type CatalogSortField = "modified.time" | "_id" | "year";
export type CatalogSortType = "asc" | "desc";
export interface CatalogBrowseFilters {
  sortField?: CatalogSortField;
  sortType?: CatalogSortType;
  year?: string;
  country?: string;
  category?: string;
}
export interface TaxonomyOption { name: string; slug: string }
```

Update `UserSettings` to consume these types. Keep `MovieSourceId` as `"phimapi"` only if UI still displays a provider label; otherwise remove `MovieSourceId`, `source`, `sourceLabel`, and `sourceRefs` together after confirming their callers.

- [ ] **Step 3: Implement a focused PhimAPI client**

```ts
const PHIMAPI_BASE = (getOptionalEnv("VITE_PHIMAPI_BASE_URL") || "https://phimapi.com").replace(/\/+$/, "");

export async function requestPhimApi<T>(path: string): Promise<T> {
  const response = await fetch(`${PHIMAPI_BASE}${path}`, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new CyphimRuntimeError({ code: "phimapi-http", message: `PhimAPI lỗi ${response.status}` });
  return response.json() as Promise<T>;
}
```

Keep retry/candidate behavior only for PhimAPI URLs. Do not catch errors into empty successful results.

- [ ] **Step 4: Implement list and detail parsers using response-provided CDN metadata**

```ts
function resolvePhimApiImage(cdnBase: string, value: unknown): string {
  const path = String(value || "").trim();
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  return `${cdnBase.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}
```

Use `data.APP_DOMAIN_CDN_IMAGE` for `/v1/api/*` lists, accept already-absolute URLs from latest/detail endpoints, and normalize every episode with `normalizeEpisodeKey` imported directly from `src/lib/episode-identity.ts`. Keep parser exports to `parsePhimApiList`, `parsePhimApiDetail`, and `resolvePhimApiImage`.

- [ ] **Step 5: Implement sole-provider public functions**

Use these endpoint mappings:

```text
getNewMovies(page)             -> /danh-sach/phim-moi-cap-nhat?page={page}
getCatalogMovies(...)          -> /v1/api/danh-sach/{listType}?...
getMovieDetail(slug)           -> /phim/{slug}
searchMovies(keyword)          -> /v1/api/tim-kiem?keyword=...&page=...
getCategoryMovies(the-loai)    -> /v1/api/the-loai/{slug}?...
getCategoryMovies(quoc-gia)    -> /v1/api/quoc-gia/{slug}?...
getTaxonomyOptions()           -> /the-loai and /quoc-gia
```

Preserve fuzzy ranking and actor/TMDB-credit enrichment, but every movie lookup inside those flows must call `requestPhimApi` only. Fetch taxonomy from its two endpoints when requested; do not persist taxonomy because Discovery's persistent cache is image-only.

- [ ] **Step 6: Delete the old façade and update direct imports**

Move TMDB declarations into `tmdb-models.ts`, ranking/trending calls into `tmdb-ranking.ts`, and gallery/title/poster helpers into `tmdb-gallery.ts`. Delete `api.ts` and update every importer returned by the audit command to use a focused module, for example:

```ts
import { getCatalogMovies } from "../services/catalog-browse";
import { searchMovies } from "../services/catalog-search";
import { getMovieDetail, getPosterUrl } from "../services/movie-detail-api";
import { getTmdbRanking } from "../services/tmdb-ranking";
```

Delete source-merging code and its OPhim-only tests. Do not add a replacement barrel; each new service file must stay within the seven-export limit.

- [ ] **Step 7: Run focused tests and verify GREEN**

Run: `pnpm test -- src/services/phimapi-catalog.test.ts src/services/api-search.test.ts src/services/api-actor-search.test.ts src/services/tmdb-ranking.test.ts`

Expected: all pass and mocked fetch sees only PhimAPI for movie data.

- [ ] **Step 8: Check affected flows and commit**

Run GitNexus `detect_changes({ scope: "compare", base_ref: "main" })`, verify only catalog/search/detail/TMDB import flows changed, then:

```bash
git add src/types src/services
git commit -m "refactor: make PhimAPI the sole movie provider"
```

---

### Task 3: Remove persistent Discovery movie caching

**Files:**
- Create: `src/state/catalog/useCatalogDiscovery.ts`
- Create: `src/state/catalog/useCatalogDiscovery.test.tsx`
- Modify: `src/pages/CatalogPage.tsx`
- Modify: `src/pages/CatalogPage.android.test.tsx`
- Modify: `src/pages/CatalogPage.quick-browse.test.tsx`

**Interfaces:**
- Produces: `useCatalogDiscovery(input): { movies, totalPages, loading, error }`.
- Consumes: catalog service functions and `filterAndroidDiscoverySearchResults`.

- [ ] **Step 1: Run impact analysis for `CatalogPage`**

Review its 17 route/component callers and both existing test suites. Warn before edits if the risk is HIGH or CRITICAL.

- [ ] **Step 2: Write a failing stale-cache regression test**

```ts
localStorage.setItem(
  "ophim_discovery_v2_catalog_phim-moi-cap-nhat_1_modified.time_desc_all_all_all_browse",
  JSON.stringify({ updatedAt: Date.now(), items: { items: [{ slug: "stale", name: "Phim cũ" }], totalPages: 1 } }),
);
apiMocks.getCatalogMovies.mockResolvedValue({
  items: [{ slug: "fresh", name: "Phim mới từ API" }],
  pagination: { currentPage: 1, totalPages: 1 },
});

renderCatalog();
expect(await screen.findByText("Phim mới từ API")).toBeTruthy();
expect(screen.queryByText("Phim cũ")).toBeNull();
expect(apiMocks.getCatalogMovies).toHaveBeenCalledTimes(1);
```

Add a search test that spies on `Storage.prototype.setItem` and proves no movie result array is persisted.

- [ ] **Step 3: Run the focused page tests and verify RED**

Run: `pnpm test -- src/pages/CatalogPage.android.test.tsx src/pages/CatalogPage.quick-browse.test.tsx`

Expected: current snapshot short-circuit makes the stale-cache assertion fail.

- [ ] **Step 4: Extract request state into the state layer**

```ts
export function useCatalogDiscovery(input: CatalogDiscoveryInput): CatalogDiscoveryState {
  const [state, setState] = useState<CatalogDiscoveryState>(INITIAL_STATE);
  useEffect(() => {
    let cancelled = false;
    setState((current) => ({ ...current, loading: true, error: "" }));
    loadCatalogDiscovery(input).then((next) => {
      if (!cancelled) setState({ ...next, loading: false, error: "" });
    }).catch((error) => {
      if (!cancelled) setState({ movies: [], totalPages: 1, loading: false, error: toMessage(error) });
    });
    return () => { cancelled = true; };
  }, [input]);
  return state;
}
```

Keep business filtering in the state/service layer. Remove `CatalogSnapshot`, both cache-key functions, `BROWSE_CACHE_TTL`, runtime-cache imports, `initialSnapshot`, and every movie-array read/write.

- [ ] **Step 5: Remove quick-browse movie warming**

Delete `warmedQuickBrowseKeysRef` and `warmQuickBrowsePreset`. Quick-browse cards only navigate through `navigateToQuickBrowse`; do not issue a metadata request on hover/focus.

- [ ] **Step 6: Keep the touched UI file within architecture limits**

Extract existing catalog grid and filter controls into focused files under `src/pages/catalog/` until `CatalogPage.tsx` is below 500 lines. UI components receive prepared values and forward callbacks; they do not call services or transform movie data.

- [ ] **Step 7: Run focused tests and verify GREEN**

Run: `pnpm test -- src/state/catalog/useCatalogDiscovery.test.tsx src/pages/CatalogPage.android.test.tsx src/pages/CatalogPage.quick-browse.test.tsx`

- [ ] **Step 8: Detect changes and commit**

Run GitNexus change detection, verify only Discovery state/rendering flows changed, then:

```bash
git add src/state/catalog src/pages/CatalogPage.tsx src/pages/catalog src/pages/CatalogPage*.test.tsx
git commit -m "fix: refresh Discovery movie data"
```

---

### Task 4: Remove active OPhim configuration, scripts, cache scopes, and copy

**Files:**
- Modify: `.env.example`
- Modify: `.github/actions/build-android/action.yml`
- Modify: `.github/workflows/release.yml`
- Modify: `.github/workflows/staging.yml`
- Modify: `package.json`
- Delete: `scripts/probe-android-direct-download.mjs`
- Modify: `src/runtime/config/app-config.ts`
- Modify: `src/runtime/cache/cache-scopes.ts`
- Modify: `src/runtime/storage/storage-policy.ts`
- Modify: `src/pages/SettingsPage.tsx`
- Modify: `src/pages/ActorPage.tsx`
- Modify: `AGENTS.md`
- Modify: `docs/GITHUB_ACTIONS_SETUP.md`
- Modify: affected tests and fixtures under `src/**/*.test.*`

**Interfaces:**
- Produces: runtime config without `ophimBaseUrl`.
- Produces: cache controls named by current purpose (`catalog` or `movieMetadata`) rather than provider.

- [ ] **Step 1: Run impact analysis for runtime config and cache scope symbols**

Run upstream impact for `AppRuntimeConfig`, `RuntimeCacheScope`, and `clearRuntimeCacheScope` before changing their fields/unions.

- [ ] **Step 2: Write failing cleanup assertions**

Update config/settings/admin tests so fixtures omit `ophimBaseUrl`, and add a contract test that reads active automation/config files and asserts these are absent:

```ts
expect(activeText).not.toMatch(/VITE_OPHIM_BASE_URL|ophim1\.com|img\.ophim\.live/iu);
expect(packageJson.scripts).not.toHaveProperty("android:probe:download");
```

- [ ] **Step 3: Run cleanup tests and verify RED**

Run: `pnpm test -- src/runtime/config src/pages/SettingsPage.test.tsx src/pages/AdminDashboardPage.test.tsx`

- [ ] **Step 4: Delete obsolete active dependencies and rename copy**

Remove OPhim environment variables from release/staging jobs, remove the probe command/file, delete the runtime config field, change cache scope `"ophim"` to `"catalog"`, and update Settings copy to describe catalog/TMDB caches accurately.

Replace provider-named test fixture servers with `PhimAPI · Vietsub` or neutral `Nguồn A` where the test is about generic playback recovery rather than providers.

- [ ] **Step 5: Audit active repository references**

Run:

```powershell
rg -n -i --glob '!docs/superpowers/specs/**' --glob '!docs/superpowers/plans/**' --glob '!node_modules/**' --glob '!dist/**' --glob '!src-tauri/gen/**' 'ophim|VITE_OPHIM'
```

Expected: no matches in active source, tests, configuration, automation, scripts, repository guidance, or operational docs. Historical approved specs/plans may retain explanatory references.

- [ ] **Step 6: Run focused tests and commit**

Run the cleanup tests, GitNexus change detection, then:

```bash
git add .env.example .github package.json scripts src AGENTS.md docs/GITHUB_ACTIONS_SETUP.md
git commit -m "chore: remove OPhim integration"
```

---

### Task 5: Verify the complete provider/cache change

**Files:**
- No production edits expected.

- [ ] **Step 1: Check architecture limits**

Run a line-count audit for touched non-test source and confirm every file is at most 500 lines, with `CatalogPage.tsx` below 500.

- [ ] **Step 2: Run full verification**

```bash
pnpm run typecheck
pnpm test
pnpm run lint
pnpm run vite:build
```

Expected: every command exits 0 with no test failures or TypeScript/ESLint errors.

- [ ] **Step 3: Verify final scope**

Run GitNexus `detect_changes({ scope: "compare", base_ref: "main" })`, inspect `git status --short`, and confirm no Android updater symbols changed in this plan.
