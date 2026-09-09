# Android navigation, icons, and discovery design

## Goal

Make Android icons deterministic, expose the existing discovery presets in a compact form, and restore list state across multi-level back navigation without changing playback or watch-history policy.

## Design

- Bundle Material Symbols locally and keep the existing shared `.material-symbols-outlined` contract.
- Treat route path and query parameters as the canonical filter/search/ranking state. Browser history then restores each entry instead of a single Android session overwriting sibling screens.
- Add one app-shell scroll restorer keyed by React Router's `location.key`; keep list payloads in the existing runtime TTL cache so restoration can happen before a network round trip.
- Extract catalog preset construction and rendering from the oversized catalog page. Desktop and Android consume the same preset objects; Android uses a compact horizontal presentation.
- Disable WebView content zoom in the durable Android `MainActivity` overlay and shared viewport. Android OS magnification and font scaling remain untouched.
- Keep TMDB ranking. PhimAPI documents only `modified.time`, `_id`, and `year` sorting; live list payloads omit `view`, and `sort_field=view` did not produce view ordering.

## Acceptance

- Installed Android build renders Material Symbols as glyphs while offline from Google Fonts.
- Catalog presets share one data source on desktop and Android.
- Catalog/search/ranking query state, cached results, and scroll position survive multiple back operations.
- Pinch and double-tap do not zoom the app WebView; scrolling and taps still work.
- Focused tests, typecheck, lint, Android prepare/compile, reinstall, and device checks are reported separately.
