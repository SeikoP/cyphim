# Android Navigation, Icons, and Presets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix Android icon packaging and zoom while adding shared discovery presets and history-entry state restoration.

**Architecture:** URL parameters own durable view state, a shell-level restorer owns scroll positions, and the existing runtime cache owns still-valid list payloads. Existing icon and preset consumers remain intact behind shared sources.

**Tech Stack:** React 18, React Router 6, TypeScript, Vitest, Tauri 2 Android/Kotlin.

**Spec:** `docs/superpowers/specs/2026-09-09-android-navigation-icons-presets-design.md`

## Global Constraints

- Keep all user-facing text in Vietnamese and retain `HashRouter`.
- Do not change watch-history sync or playback behavior.
- Do not edit generated Android output as the source of truth.
- Add no dependency; prefer existing runtime cache and native WebView settings.

### Task 1: Package icons and disable WebView zoom

- [x] Reproduce the icon fallback on the installed Android app and inspect the production bundle contract.
- [x] Add the WOFF2 asset, local `@font-face`, Android `WebSettings`, and a non-scalable app viewport.

### Task 2: Share discovery presets

- [x] Add a failing test for the shared preset source rendered in Android catalog mode.
- [x] Extract the compact renderer; desktop and Android consume the same preset objects.

### Task 3: Restore route state and data

- [x] Add failing unit tests for history-entry scroll storage/restoration and catalog cache TTL.
- [x] Add the shell-level scroll restorer and cache `useCatalogMovies` results through `runtime-cache`.
- [x] Scope Android catalog/search/ranking session state by history entry and add multi-level route regression tests.

### Task 4: Verify and deliver

- [x] Run focused tests, typecheck, lint, and the full suite; preserve the recorded unrelated HomePage baseline failure.
- [x] Run `pnpm run android:prepare`; compile the Android debug APK through the repo's rebuild workflow.
- [x] Reinstall the debug APK and verify icon glyphs, compact presets, multi-level Back restoration, double-tap, pinch, scrolling, and taps on USB.
