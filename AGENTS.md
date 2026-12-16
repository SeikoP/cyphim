# Repository Guidelines

## Project Structure & Module Organization
CyPhim is a Vite + React + TypeScript web app packaged with Tauri 2 for desktop and Android.

- `src/` contains the React application code.
- `public/` contains static frontend assets served by Vite.
- `src-tauri/` contains the Rust/Tauri backend and native platform configuration.
- `src-tauri/android/` is the source-of-truth overlay for custom Android files.
- `src-tauri/gen/android/` is generated and ignored. Do not rely on edits there unless the matching source script or overlay is also updated.
- `scripts/` contains project automation for Tauri, Android generation, local environment setup, signing, and asset sync.
- `supabase/` contains the Supabase schema/seed config for the cloud sync backend.
- `workers/tmdb-proxy/` is a Cloudflare Worker that proxies TMDB (used when TMDB is blocked directly).
- `dist/`, `node_modules/`, `src-tauri/target/`, `src-tauri/gen/android/`, logs, temp files, and local env folders are generated or local-only and should not be committed.

Keep reusable UI and utilities close to the feature they support. Keep behavior tests next to the code they cover as `*.test.*` / `*.spec.*`.

## Build, Test, and Development Commands
This repo uses pnpm with `pnpm-lock.yaml`. Do not mix package managers or add another lockfile.

- `pnpm install` installs dependencies.
- `pnpm run tauri -- <args>` runs the Tauri CLI through the repo wrapper, which also prepares Rust/Android toolchain environment for raw Tauri subcommands.
- `pnpm run dev` starts Tauri desktop development.
- `pnpm run desktop:dev` is an alias for Tauri desktop development.
- `pnpm run vite:dev` starts only the Vite frontend server on port `1420`.
- `pnpm run vite:build` runs `tsc` then builds only the Vite frontend bundle.
- `pnpm run build` creates a production Tauri build.
- `pnpm run desktop:build` is an alias for the production Tauri desktop build.
- `pnpm run typecheck` runs `tsc --noEmit`.
- `pnpm run lint` runs ESLint for `src/**/*.{ts,tsx}`.
- `pnpm test` runs the Vitest suite.
- `pnpm run test:watch` starts Vitest in watch mode.
- `pnpm run android:prepare` ensures the generated Android project exists and syncs overlays/icons.
- `pnpm run android:init` force-regenerates the Android project, then reapplies repo patches and icon sync.
- `pnpm run android:test` runs the USB Android workflow. It reuses an installed debug APK by default, prepares Vite/HMR and `adb reverse`, opens `scrcpy`, records logcat, queues the Maestro smoke flow, and launches the app.
- `pnpm run android:test -- --Rebuild` runs the same workflow but rebuilds/reinstalls the debug APK first.
- `pnpm run android:build` builds Android through Tauri.
- `pnpm run android:build:release` builds release APK targets.
- `pnpm run android:signing:setup` patches the generated Android app for release signing and runtime version env vars.
- `pnpm run android:icons:sync` copies launcher icons from `src-tauri/icons/android/` into the generated Android app resources.
- `pnpm run android:probe:download -- <slug...>` probes sample PhimAPI episode sources and reports whether Android direct media playback is available.
- `pnpm run env:local:init` creates `.env.local` from `.env.example` without overwriting an existing local file.
- `pnpm run version:sync -- <x.y.z>` syncs the app version across `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
- `pnpm run updater:configure` writes updater endpoint/public key settings into `src-tauri/tauri.conf.json` from `CYPHIM_UPDATER_*` env vars.
- `pnpm run run:desktop` runs the helper PowerShell desktop workflow, including prerequisite checks and optional release binary execution.
- `pnpm run run:android` is an alias for `android:test`.
- `powershell -ExecutionPolicy Bypass -File .\scripts\run-desktop.ps1 -Release` smoke-runs the desktop release binary, building it first only when `src-tauri\target\release\CyPhim.exe` is missing.

Check `package.json` before adding or changing commands.

## Android & Tauri Notes
For Android changes, prefer editing the durable source:

- Put custom Android source/resources in `src-tauri/android/` when they should be copied into the generated app.
- Update `scripts/ensure-android-generated.mjs` when generation needs to patch Gradle or generated project files.
- Prefer `pnpm run tauri -- <args>` over invoking `tauri` directly so the repo wrapper can inject the expected Cargo PATH and Android NDK linker environment.
- Run `pnpm run android:prepare` after Android generation changes and verify the generated output. This script is also responsible for reapplying generated-project patches such as buildSrc wrapper fixes, Media3 dependencies, debug `applicationIdSuffix`, native-lib extraction, and launcher icon sync.
- `pnpm run android:prepare` also restores the debug Android variant to install as `com.cyphim.app.dev`, so adb/package checks should target the `.dev` package for debug sessions.
- When a rebuild is requested, `scripts/run-android-test.ps1` delegates to `scripts/run-android.ps1`, whose adb proxy redirects Tauri launch requests from `com.cyphim.app/.MainActivity` to `com.cyphim.app.dev/com.cyphim.app.MainActivity`.
- Run `pnpm run android:init` instead of editing `src-tauri/gen/android/` manually when the generated Android project needs to be recreated from scratch.
- Use `pnpm run android:icons:sync` when launcher assets under `src-tauri/icons/android/` change and you only need to resync generated Android resources without a full regenerate.
- Use `pnpm run android:signing:setup` after `pnpm run android:init` when release signing or Android version env wiring must be restored in the generated Gradle project.
- On Windows, `powershell -ExecutionPolicy Bypass -File .\scripts\setup-android.ps1 -CheckOnly` is the repo's manual Android prerequisite check; it treats Android Studio as optional when exactly one USB device is ready, but still requires Android Studio when no USB target is available for `tauri android dev`.
- Use `powershell -ExecutionPolicy Bypass -File .\scripts\create-android-keystore.ps1 -Password "<password>"` to create the local Android release keystore plus the matching `.base64.txt` payload for CI secrets.
- Vite hot reload only applies to the React WebView bundle. Native Android changes in Kotlin, XML layouts, drawables, manifests, Gradle files, or Tauri plugins require syncing overlays and reinstalling the debug app before they are visible on a USB device or emulator.
- For React/WebView-only changes, rerun `pnpm run android:test`; it reuses the installed debug APK while refreshing Vite/HMR and `adb reverse` without rebuilding.
- The Vite readiness helper probes both `/` and `/@vite/client`; during Android flows it also requires HMR on port `1421`, and it may spawn `pnpm run vite:dev` in the background when no reusable dev server is ready.
- For native Android UI verification on a connected device, run `pnpm run android:prepare`, a targeted Gradle resource/compile task, then reinstall with `pnpm run android:test -- --Rebuild` or the relevant Gradle `install*Debug` task before taking screenshots.
- `pnpm run android:test` is USB-only fail-fast: it requires exactly one physical device unless `ANDROID_SERIAL` is set, prepares ports `1420` and `1421`, and writes logcat to `.tmp/logs/android-test.log`.
- For additional runtime logs, use `adb -s <serial> logcat` in a separate terminal.
- When a phone is connected over USB, prefer adb for Android verification that does not require a rebuild, such as checking installed packages, activity stacks, logcat, screenshots, and force-stopping/relaunching the current installed app.
- For Android source troubleshooting, `pnpm run android:probe:download -- <slug...>` can quickly check whether upstream episode sources resolve to direct media URLs that the native player can consume.
- Keep `src-tauri/tauri.conf.json` as the source for the app identifier, product name, dev URL, and bundle settings.

The debug Android package should match the Tauri CLI launch target unless the launch command is updated at the same time.

## Coding Style & Naming Conventions
Follow nearby TypeScript, React, Rust, Kotlin, and script style.

- Use `PascalCase` for React components.
- Use `camelCase` for variables and functions.
- Use `kebab-case` for route and asset filenames unless local code uses another convention.
- Prefer small, focused modules with explicit names.
- Avoid broad rewrites, unrelated refactors, and cosmetic churn while making targeted fixes.

Keep formatting automated through the project’s configured tools. Add comments only when they clarify non-obvious logic.

### Product & UI Conventions (from `.github/copilot-instructions.md`)
These violate framework defaults and are easy to get wrong — honor them:

- **All user-facing UI text (labels, errors, placeholders, tooltips) must be in Vietnamese.** Comments may be Vietnamese or English; identifiers/routes stay English.
- Routing must use **`HashRouter`**, never `BrowserRouter`.
- Desktop/Android-only: do not write web-only/SSR code (`next/headers`, `cookies()`, server components).
- Catalog, search, detail, slugs, and watch-history identity come from **PhimAPI only** (`https://phimapi.com`, override via `VITE_PHIMAPI_BASE_URL`). TMDB is used for metadata/ranking via a proxy (`/__cyphim_tmdb` dev proxy or `workers/tmdb-proxy`).
- Supplemental playback sources (`src/services/playback-providers/`, currently NguonC via `VITE_NGUONC_BASE_URL`) only add backup servers in the player. They must match the PhimAPI movie strictly (title + year/series check), keep PhimAPI episode identity (`movieSlug + episodeKey`), load in the background, and fail silently.
- Use React Context + hooks, **not Redux**.
- Supabase Auth uses `@supabase/supabase-js` (browser client), not `@supabase/ssr`.
- **Anti-hardcode design system**: before adding new arbitrary color/surface/border/radius/shadow/spacing values or repeating UI arrays (links, tabs, chips, menus), reuse the semantic classes in `src/index.css` and constants in `src/lib/ui-config.ts`. Record a pattern in centralized config once it appears in 2+ places.
- Every cloud/API call should handle errors (`.catch()` or equivalent) so cloud failures never block UX.

## Architecture Rules v2
These rules apply to application source unless an exception is stated.

### Current Repo Layer Mapping
The canonical architecture layers are mandatory for new modules. For existing code, use this mapping until files are moved intentionally:

- `src/pages/`, `src/components/`, and UI-only CSS are treated as `/ui`.
- `src/contexts/`, UI state hooks, and view-model-like adapters are treated as `/state`.
- `src/services/`, `src/runtime/` integrations, and network/storage adapters are treated as `/services`.
- `src/types/` and domain type-only files are treated as `/models`.
- `src/domain/` (e.g. `playback`, `media`) holds pure domain logic and is treated as `/models`-adjacent.
- `src/features/` groups cohesive feature modules (e.g. `player`, `android-design-system`); mirror the layer rules within each feature's subfolders.
- Pure helpers under `src/lib/`, pure `src/runtime/*` helpers, and feature-local pure helpers are treated as `/utils`.
- App-wide constants should live in explicit constants files, not mixed into UI or service modules.

Do not perform broad directory moves just to satisfy the canonical layout during a hotfix. Apply the layer rules to new or touched code and leave a TODO for larger moves.

### File and Function Size
- Hard file limit: 500 lines. Block changes that push a non-exempt file past this limit.
- Soft file limit: 300 lines. Warn and propose a split when a non-exempt file passes this limit.
- File-size exceptions: generated files, migration files, and test fixtures.
- Function limit: 40 lines per function.
- Function-size exception: sequential logic may exceed the limit when splitting would harm readability.
- When editing a file already above the soft limit, keep the patch minimal and avoid adding another responsibility.
- When editing a file already above 400 lines, prefer extracting the touched responsibility unless the work is an urgent hotfix.

### Mandatory Layer Structure
Use this layer structure and preserve the import direction:

- `/ui`: views, composables, XML layouts only.
- `/state`: view models and UI state classes.
- `/services`: repositories, use cases, and API clients.
- `/models`: data classes, interfaces, enums, and type aliases.
- `/utils`: pure functions, extensions, and helpers.
- `/constants`: app-wide constants and config keys.

Allowed import direction:

- `ui -> state -> models`
- `state -> services -> models`
- `services -> utils -> models`
- `utils -> models`

`utils` and `models` must not import `ui`, `state`, or `services`.

### Responsibility and UI Boundaries
- One file should have one primary responsibility.
- File names must describe the responsibility clearly. Do not use generic names such as `Utils.kt` or `Helper.kt`.
- UI files should only render and forward events.
- UI files must not call APIs, transform data, or contain business conditions.
- React pages may compose services through state hooks or action handlers, but transformation, sync policy, persistence, and conflict resolution must live outside UI.
- XML layouts may define visual structure only. Native behavior belongs in Activity/ViewModel/service code.
- Cross-platform differences should be isolated behind platform policy helpers, not spread through repeated `isAndroid` branches.

### Export and Component Density
- Maximum 7 exports per file.
- Barrel index files may export up to 15 items.
- Maximum 2 primary components per file.
- Companion small components under 20 lines may stay in the same file.

### Refactor Triggers
Refactor when a file violates any of these conditions:

- More than 400 lines.
- More than 3 unrelated responsibilities.
- More than 2 layers mixed in one file.
- An import cycle appears.

Hotfixes do not require refactoring first. Add a TODO instead when refactoring would delay the hotfix.

### Module Creation
Create a new module when:

- A feature has 3 or more related files.
- A feature can be reused independently.
- A feature has its own lifecycle.

Do not create a new module for a single utility.

### Cloud Sync and Playback Rules
- For signed-in cloud-enabled users, watch history is cloud-authoritative across desktop and Android unless a task explicitly changes that policy.
- Any watch-progress change must preserve `movieSlug + episodeKey` identity so selecting a new episode cannot be overwritten by a previous episode session.
- Sync conflict rules must be covered by tests for both stale-local and stale-cloud cases.
- Do not introduce local-first fallback for watch history without documenting the exact offline behavior and adding a regression test.
- Player progress writers should emit normalized progress events; they should not decide cloud merge policy.
- Desktop and Android playback changes must be checked for parity when they touch shared resume, seek, episode selection, or watch-history code.

### Change Safety Rules
- Keep hotfixes narrow: fix the failing behavior first, then leave TODOs for architecture cleanup when needed.
- Do not combine visual redesign, sync policy changes, and native player behavior changes in one patch unless the user explicitly asks for all of them.
- Before changing shared services, search for all call sites and update or add focused tests for the highest-risk caller.
- When a bug is reported with a concrete flow, add a regression test that describes that flow in behavior terms.
- Do not edit generated Android output as the only fix; update the overlay or generation script and run `pnpm run android:prepare` when relevant.

### Testing Rule Exceptions
- Test files are exempt from layer rules.
- Test files are exempt from export limits.
- Test files still follow the 500-line hard limit.

## Testing Guidelines
Add or update tests for logic changes, behavior changes, bug fixes, and easy-to-regress edge cases. Prefer observable behavior over implementation details.

Tests live next to the code they cover as `*.test.{ts,tsx}` (Vitest via `src/test/setup.ts`).

Pure UI changes—layout, spacing, colors, typography, icons, visual effects, responsive presentation, and user-facing copy—do not require creating or updating test files. Verify them with the narrowest useful static check and visual inspection on the affected target. Add a test only when the UI change also alters behavior, state, routing, data flow, accessibility semantics, or fixes a regression that can be asserted reliably.

Before handing off changes:

- Run the narrowest relevant command first.
- Run `pnpm run typecheck` for TypeScript-facing changes.
- Run `pnpm test` when behavior or shared utilities change.
- Run `pnpm run lint` when touching code style or React/TypeScript source broadly.
- For Android generation changes, run `pnpm run android:prepare`.
- Do not run Android builds just to check WebView-only changes. Prefer static checks, `pnpm run android:prepare`, targeted Gradle compile tasks, and adb-based inspection on a USB-connected phone when available.
- For native Android UI/resources/Kotlin changes that must be visually verified on USB, rebuild/reinstall the debug app with `pnpm run android:test -- --Rebuild` or a targeted Gradle `install*Debug` task before screenshot comparison. Only run `pnpm run android:build` / release builds when an APK artifact is needed or the user explicitly asks for a build artifact.

If a command cannot be run, state exactly what was not verified and why.

## Commit & Pull Request Guidelines
Keep commits focused and descriptive. Use short imperative subjects such as `Fix Android debug launch package` or conventional prefixes like `fix:`, `feat:`, and `chore:` if the surrounding history uses them.

- Before committing, show the current branch, inspect `git status --short`, and review the staged diff.
- After completing and verifying a requested change, automatically create a focused commit for the related files.
- Commit only files related to the requested change. Do not include unrelated or pre-existing user edits.
- Before pushing, state the target remote and branch, and confirm the local branch is ahead of that target.
- After committing, automatically push the current branch to its configured upstream only when the committed change delivers a complete requested feature, bug fix, or new reusable component. Do not auto-push documentation-only, rule-only, exploratory, WIP, or partial changes unless explicitly instructed.
- Never force-push, amend pushed commits, or push unrelated commits unless explicitly instructed.

Pull requests should include:

- A concise summary.
- The reason for the change.
- Commands run.
- Screenshots or recordings for visible UI changes.
- Related issues when available.
- Known limitations or follow-up work.

## Agent-Specific Instructions
Inspect existing files before editing and preserve user changes. Prefer minimal patches. Never use destructive git commands unless explicitly requested. Work with any existing uncommitted changes instead of reverting them.

Use `rg` / `rg --files` for searches when available. Prefer `apply_patch` for manual edits. Do not edit generated output as the only fix when a source script, template, or overlay controls it.
