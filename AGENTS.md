# Repository Guidelines

## Project Structure & Module Organization
CyPhim is a Vite + React + TypeScript web app packaged with Tauri 2 for desktop and Android.

- `src/` contains the React application code.
- `public/` contains static frontend assets served by Vite.
- `src-tauri/` contains the Rust/Tauri backend and native platform configuration.
- `src-tauri/android/` is the source-of-truth overlay for custom Android files.
- `src-tauri/gen/android/` is generated and ignored. Do not rely on edits there unless the matching source script or overlay is also updated.
- `scripts/` contains project automation for Tauri, Android generation, local environment setup, signing, and asset sync.
- `dist/`, `node_modules/`, `src-tauri/target/`, `src-tauri/gen/android/`, logs, temp files, and local env folders are generated or local-only and should not be committed.

Keep reusable UI and utilities close to the feature they support when practical. Add tests next to the code they cover as `*.test.*` / `*.spec.*`, or follow an existing test directory if one is introduced.

## Build, Test, and Development Commands
This repo uses npm with `package-lock.json`. Do not mix package managers or add another lockfile.

- `npm install` installs dependencies.
- `npm run tauri -- <args>` runs the Tauri CLI through the repo wrapper, which also prepares Rust/Android toolchain environment for raw Tauri subcommands.
- `npm run dev` starts Tauri desktop development.
- `npm run desktop:dev` is an alias for Tauri desktop development.
- `npm run vite:dev` starts only the Vite frontend server on port `1420`.
- `npm run vite:build` runs `tsc` then builds only the Vite frontend bundle.
- `npm run build` creates a production Tauri build.
- `npm run desktop:build` is an alias for the production Tauri desktop build.
- `npm run typecheck` runs `tsc --noEmit`.
- `npm run lint` runs ESLint for `src/**/*.{ts,tsx}`.
- `npm test` runs the Vitest suite.
- `npm run test:watch` starts Vitest in watch mode.
- `npm run android:prepare` ensures the generated Android project exists and syncs overlays/icons.
- `npm run android:init` force-regenerates the Android project, then reapplies repo patches and icon sync.
- `npm run android:dev` runs the Android development workflow.
- `npm run android:fast` ensures a reusable Vite dev server is ready, refreshes and verifies `adb reverse` for ports `1420` and `1421`, and reuses an already-running Android dev APK session without rebuilding, reinstalling, or launching the app.
- `npm run android:logs -- <logcat args...>` streams `adb logcat` from the selected Android device and forwards any extra logcat arguments after `--`.
- `npm run android:build` builds Android through Tauri.
- `npm run android:build:release` builds release APK targets.
- `npm run android:signing:setup` patches the generated Android app for release signing and runtime version env vars.
- `npm run android:icons:sync` copies launcher icons from `src-tauri/icons/android/` into the generated Android app resources.
- `npm run android:probe:download -- <slug...>` probes sample OPhim episode sources and reports whether Android direct media playback is available.
- `npm run android:ffmpeg:build:wsl -- <abi> [ffmpeg-version]` builds the Android FFmpeg CLI binary under WSL and writes `src-tauri/android-jniLibs/<abi>/libffmpeg_exec.so`.
- `npm run env:local:init` creates `.env.local` from `.env.example` without overwriting an existing local file.
- `npm run version:sync -- <x.y.z>` syncs the app version across `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
- `npm run updater:configure` writes updater endpoint/public key settings into `src-tauri/tauri.conf.json` from `CYPHIM_UPDATER_*` env vars.
- `npm run run:desktop` runs the helper PowerShell desktop workflow, including prerequisite checks and optional release binary execution.
- `npm run run:android` is an alias for the Android PowerShell workflow.
- `powershell -ExecutionPolicy Bypass -File .\scripts\run-desktop.ps1 -Release` smoke-runs the desktop release binary, building it first only when `src-tauri\target\release\CyPhim.exe` is missing.

Check `package.json` before adding or changing commands.

## Android & Tauri Notes
For Android changes, prefer editing the durable source:

- Put custom Android source/resources in `src-tauri/android/` when they should be copied into the generated app.
- Update `scripts/ensure-android-generated.mjs` when generation needs to patch Gradle or generated project files.
- Prefer `npm run tauri -- <args>` over invoking `tauri` directly so the repo wrapper can inject the expected Cargo PATH and Android NDK linker environment.
- Run `npm run android:prepare` after Android generation changes and verify the generated output. This script is also responsible for reapplying generated-project patches such as buildSrc wrapper fixes, Media3 dependencies, debug `applicationIdSuffix`, native-lib extraction, and launcher icon sync.
- `npm run android:prepare` also restores the debug Android variant to install as `com.cyphim.app.dev`, so adb/package checks should target the `.dev` package for debug sessions.
- `npm run android:dev` uses an adb proxy wrapper so Tauri launch requests that still target `com.cyphim.app/.MainActivity` are redirected to the installed debug package `com.cyphim.app.dev/com.cyphim.app.MainActivity`.
- Run `npm run android:init` instead of editing `src-tauri/gen/android/` manually when the generated Android project needs to be recreated from scratch.
- Use `npm run android:icons:sync` when launcher assets under `src-tauri/icons/android/` change and you only need to resync generated Android resources without a full regenerate.
- Use `npm run android:signing:setup` after `npm run android:init` when release signing or Android version env wiring must be restored in the generated Gradle project.
- On Windows, `powershell -ExecutionPolicy Bypass -File .\scripts\setup-android.ps1 -CheckOnly` is the repo's manual Android prerequisite check; it treats Android Studio as optional when exactly one USB device is ready, but still requires Android Studio when no USB target is available for `tauri android dev`.
- Use `powershell -ExecutionPolicy Bypass -File .\scripts\create-android-keystore.ps1 -Password "<password>"` to create the local Android release keystore plus the matching `.base64.txt` payload for CI secrets.
- Vite hot reload only applies to the React WebView bundle. Native Android changes in Kotlin, XML layouts, drawables, manifests, Gradle files, or Tauri plugins require syncing overlays and reinstalling the debug app before they are visible on a USB device or emulator.
- Use `npm run android:fast` after `npm run android:dev` has already started the debug APK and only React/WebView files changed; it reuses or starts Vite and refreshes `adb reverse` for ports `1420` and `1421` without launching the app. If the app is no longer running, use `npm run android:dev` again so Tauri starts the Android dev runtime correctly.
- The Vite readiness helper probes both `/` and `/@vite/client`; during Android flows it also requires HMR on port `1421`, and it may spawn `npm run vite:dev` in the background when no reusable dev server is ready.
- For native Android UI verification on a connected device, run `npm run android:prepare`, a targeted Gradle resource/compile task, then reinstall with `npm run android:dev` or the relevant Gradle `install*Debug` task before taking screenshots.
- `npm run android:dev` is USB-only fail-fast: it requires exactly one ready device unless `ANDROID_SERIAL` is set, sets `adb reverse` for ports `1420` and `1421`, reuses or respawns the Vite dev server as needed, and mirrors session logs into `.tmp/logs/android-dev*.log` plus `.tmp/logs/android-dev.latest.log`.
- Use `npm run android:logs` in a separate terminal for runtime `adb logcat` output while `npm run android:dev` is running.
- When a phone is connected over USB, prefer adb for Android verification that does not require a rebuild, such as checking installed packages, activity stacks, logcat, screenshots, and force-stopping/relaunching the current installed app.
- For Android source troubleshooting, `npm run android:probe:download -- <slug...>` can quickly check whether upstream episode sources resolve to direct media URLs that the native player can consume.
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

## Architecture Rules v2
These rules apply to application source unless an exception is stated.

### Current Repo Layer Mapping
The canonical architecture layers are mandatory for new modules. For existing code, use this mapping until files are moved intentionally:

- `src/pages/`, `src/components/`, and UI-only CSS are treated as `/ui`.
- `src/contexts/`, UI state hooks, and view-model-like adapters are treated as `/state`.
- `src/services/`, `src/runtime/` integrations, and network/storage adapters are treated as `/services`.
- `src/types/` and domain type-only files are treated as `/models`.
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
- Do not edit generated Android output as the only fix; update the overlay or generation script and run `npm run android:prepare` when relevant.

### Testing Rule Exceptions
- Test files are exempt from layer rules.
- Test files are exempt from export limits.
- Test files still follow the 500-line hard limit.

## Testing Guidelines
Add or update tests for behavior changes, bug fixes, and easy-to-regress edge cases. Prefer testing observable behavior over implementation details.

Before handing off changes:

- Run the narrowest relevant command first.
- Run `npm run typecheck` for TypeScript-facing changes.
- Run `npm test` when behavior or shared utilities change.
- Run `npm run lint` when touching code style or React/TypeScript source broadly.
- For Android generation changes, run `npm run android:prepare`.
- Do not run Android builds just to check WebView-only changes. Prefer static checks, `npm run android:prepare`, targeted Gradle compile tasks, and adb-based inspection on a USB-connected phone when available.
- For native Android UI/resources/Kotlin changes that must be visually verified on USB or emulator, rebuild/reinstall the debug app with `npm run android:dev` or a targeted Gradle `install*Debug` task before screenshot comparison. Only run `npm run android:build` / release builds when an APK artifact is needed or the user explicitly asks for a build artifact.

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

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **cyphim** (3914 symbols, 10110 relationships, 300 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> Index stale? Run `node .gitnexus/run.cjs analyze` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? `npx gitnexus analyze` (npm 11 crash → `npm i -g gitnexus`; #1939).

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows. For regression review, compare against the default branch: `detect_changes({scope: "compare", base_ref: "main"})`.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `query({search_query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `context({name: "symbolName"})`.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method without first running `impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit changes without running `detect_changes()` to check affected scope.

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/cyphim/context` | Codebase overview, check index freshness |
| `gitnexus://repo/cyphim/clusters` | All functional areas |
| `gitnexus://repo/cyphim/processes` | All execution flows |
| `gitnexus://repo/cyphim/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
