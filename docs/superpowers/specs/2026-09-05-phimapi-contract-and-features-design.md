# PhimAPI Contract Alignment and Feature Integration

## Goal

Align CyPhim with the current KKPhim/PhimAPI payloads, make search and discovery filters accurate, and expose the useful metadata endpoints without weakening playback, cloud history, or Android parity.

## Scope

This change covers the complete PhimAPI integration reviewed on 2026-09-05:

1. Preserve the movie and episode fields that current PhimAPI payloads expose and CyPhim needs.
2. Apply search filters, sorting, limits, and pagination at the API rather than to a partial client-side result set.
3. Resolve TMDB and IMDb entries directly to playable PhimAPI movies when identifiers are available.
4. Add trailer, people, keyword, language, release-year, home-latest, and image-fallback capabilities.
5. Add regression tests based on the observed legacy and v1 response shapes.
6. Split the oversized mixed-purpose API service along existing service boundaries while preserving behavior for unaffected callers.

The change does not add another movie provider, replace TMDB ranking/discover data, change watch-history authority, alter episode identity, redesign the player, persist catalog snapshots, or consume SEO/breadcrumb payloads that have no application use.

## Source Contract

PhimAPI is treated as the movie catalog, detail, and playback source. The implementation accepts both response families currently returned by the service:

- legacy responses with `status`, top-level `items`, `movie`, `episodes`, and `pagination`;
- v1 responses with `status`, `data.items` or `data.item`, `data.params.pagination`, and `APP_DOMAIN_CDN_IMAGE`.

Auxiliary metadata endpoints use `success`, `status_code`, and `data`. A response is successful only when the HTTP response succeeds and its applicable status marker does not report failure.

The supported endpoint set is:

- `/danh-sach/phim-moi-cap-nhat` and `/v1/api/home` for recent/home movies;
- `/v1/api/danh-sach/{type}`, `/v1/api/the-loai/{slug}`, and `/v1/api/quoc-gia/{slug}` for discovery;
- `/v1/api/tim-kiem` for server-side search;
- `/phim/{slug}`, `/phim/id/{id}`, `/tmdb/{type}/{id}`, and `/imdb/title/{id}` for exact detail lookup;
- `/the-loai`, `/quoc-gia`, and `/nam-phat-hanh` for filter options;
- `/v1/api/phim/{slug}/images`, `/peoples`, and `/keywords` for optional detail enrichment.

Documented routes that return `status: false` in live probes, including the current `phim-chieu-rap` list route, are not exposed as supported application options.

## Model and Parsing

`Movie` gains provider-neutral fields for the data used by the application: `type`, `status`, `episode_total` normalized as `total_episodes`, `alternative_names`, `trailer_url`, `view`, `chieurap`, and the existing `_id`. `EpisodeItem.filename` is retained during normalization.

External scores preserve valid zero values instead of treating zero as missing. IDs remain strings to avoid coercion surprises. Relative image paths use the response CDN base when supplied and fall back to `https://phimimg.com`.

Movie-type detection uses the normalized provider `type` first and only falls back to the existing episode/category heuristic for stored legacy records. The accepted provider values are normalized into `single`, `series`, `hoathinh`, or `tvshows`; unknown values remain non-fatal.

List pagination is normalized from either top-level `pagination` or `data.params.pagination`. `totalPages` is used when present; otherwise it is calculated from `totalItems / totalItemsPerPage`. Empty or malformed pagination falls back to the requested page without manufacturing additional pages.

## Service Structure

The PhimAPI responsibility moves out of the current oversized `src/services/api.ts` into focused service files:

- `src/services/phimapi/http.ts`: base URL selection, HTTP/JSON validation, and provider error normalization;
- `src/services/phimapi/parsers.ts`: list, detail, episode, score, image, people, and keyword normalization;
- `src/services/phimapi/catalog.ts`: catalog, taxonomy, years, home, and paginated search endpoints;
- `src/services/phimapi/detail.ts`: slug/ID/TMDB/IMDb lookup and optional metadata endpoints;
- `src/services/phimapi/search.ts`: fuzzy variants and actor enrichment, using exact TMDB lookup before title fallback.

TMDB ranking and gallery behavior remains in the existing TMDB service area. Active callers migrate to the focused modules; compatibility re-exports are kept only where needed during the change and must respect the repository export limits. No new dependency is introduced.

## Search and Discovery

A paginated search operation accepts:

- keyword and page;
- `limit` up to 64;
- category, country, year or year range;
- `sort_field`, `sort_type`, and `sort_lang`.

Catalog keyword mode and the desktop search page use this operation and display the server-provided total page count. They do not set `ignoreBrowseFilters`, re-filter a partial page as if it were the complete result set, or synthesize pagination from the number of locally loaded items.

Actor search remains supported. TMDB person credits containing `media_type` and `id` resolve through `/tmdb/{type}/{id}` first. Title matching remains a fallback only when the exact identifier endpoint has no matching PhimAPI movie. Results continue to be deduplicated by TMDB ID, then `_id`, then slug.

Discovery exposes the working `sort_lang` values `vietsub`, `thuyet-minh`, and `long-tieng`. Release years come from `/nam-phat-hanh`, including pre-2000 titles; if the endpoint fails, the existing locally generated year list remains available so discovery is not blocked.

## Exact TMDB and IMDb Navigation

Home and Ranking entries with a TMDB media type and ID attempt exact PhimAPI lookup before navigation. A successful lookup opens `/phim/{slug}` directly. A not-found or temporary lookup failure falls back to the existing title search so the user is never stranded.

The IMDb lookup is exposed at the service layer for stored records and future deep links, but no new IMDb-only route is added because current UI entries already carry TMDB identifiers in the relevant flows.

## Detail Enrichment

Movie detail renders immediately from the base detail endpoint. Images, people, and keywords load concurrently afterward and are optional: failure of any enrichment request must not hide the movie, episodes, or playback actions.

- `trailer_url` adds a trailer action only when it is a valid HTTP(S) URL. It opens through the repository's existing external-link behavior.
- People enrich the existing cast section with profile images, character/job, and department. Text actors from the base detail remain the fallback.
- API keywords replace generated keyword chips when non-empty. The current generated keywords remain the fallback.
- PhimAPI images are used when the existing TMDB gallery has no useful remote images or its request fails. Duplicate URLs are removed; the existing movie poster/thumb remains the final fallback.

Auxiliary response image/profile paths are combined only with size bases supplied in the same response. Missing paths do not produce broken URLs.

## Home Latest Movies

Home adds a compact recent-movies section backed by `/v1/api/home`, limited to the existing home preview density. It reuses the existing movie card and navigation behavior, performs no persistent catalog caching, and reports failure only inside that section. Personal library, continue-watching, schedule, and TMDB trending sections remain independent.

## Error Handling

- HTTP errors, HTML responses, invalid JSON, `status: false`, `status: "error"`, and `success: false` become typed runtime API errors.
- Optional detail enrichment failures degrade to existing data.
- Exact TMDB/IMDb lookup distinguishes not-found from malformed responses and network failure, but both preserve the existing title-search fallback in UI navigation.
- Rapid search/filter changes ignore superseded results through the existing effect cancellation pattern.
- Empty keywords return an empty successful result without a network request.

## Testing

Tests are written before each behavior change and cover:

- legacy and v1 list/detail fixtures with `_id`, `type`, `episode_total`, zero scores, CDN-relative images, and episode filenames;
- boolean, string, and auxiliary success/failure envelopes;
- server query construction for every supported search filter and page;
- total-page normalization for both pagination shapes;
- movie-type detection using provider type and legacy fallback;
- exact TMDB/IMDb lookup and title fallback;
- trailer visibility and URL validation;
- people and keyword enrichment success, empty data, and non-blocking failure;
- PhimAPI image fallback without replacing a successful TMDB gallery;
- release-year endpoint success and local fallback;
- Home recent-movie success, loading, empty, and error states;
- desktop and Android search/discovery behavior for the concrete filtered-search flow.

Focused tests run first. Final verification runs `pnpm run typecheck`, `pnpm test`, `pnpm run lint`, and `pnpm run vite:build`. No Android build is required because the change is confined to shared React/TypeScript code; Android-facing React tests provide parity coverage.

## Delivery

Before implementation edits, CodeGraph impact analysis is required for each touched function or component. Before committing implementation, CodeGraph change detection must complete without partial/truncated results; if the local index cannot provide that command, the index is refreshed and the closest complete affected-test/change analysis is recorded.

The existing user changes in repository guidance, CI, and Android updater files are preserved and excluded from commits. The design is committed separately. Implementation is delivered in focused commits and pushed to the configured upstream only after the complete feature passes verification.
