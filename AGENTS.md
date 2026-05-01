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
- `npm run dev` starts Tauri desktop development.
- `npm run vite:dev` starts only the Vite frontend server on port `1420`.
- `npm run build` creates a production Tauri build.
- `npm run typecheck` runs `tsc --noEmit`.
- `npm run lint` runs ESLint for `src/**/*.{ts,tsx}`.
- `npm test` runs the Vitest suite.
- `npm run android:prepare` ensures the generated Android project exists and syncs overlays/icons.
- `npm run android:dev` runs the Android development workflow.
- `npm run android:build` builds Android through Tauri.
- `npm run android:build:release` builds release APK targets.

Check `package.json` before adding or changing commands.

## Android & Tauri Notes
For Android changes, prefer editing the durable source:

- Put custom Android source/resources in `src-tauri/android/` when they should be copied into the generated app.
- Update `scripts/ensure-android-generated.mjs` when generation needs to patch Gradle or generated project files.
- Run `npm run android:prepare` after Android generation changes and verify the generated output.
- When a phone is connected over USB, prefer adb for Android verification that does not require a rebuild, such as checking installed packages, activity stacks, logcat, screenshots, and force-stopping/relaunching the current installed app.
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

## Testing Guidelines
Add or update tests for behavior changes, bug fixes, and easy-to-regress edge cases. Prefer testing observable behavior over implementation details.

Before handing off changes:

- Run the narrowest relevant command first.
- Run `npm run typecheck` for TypeScript-facing changes.
- Run `npm test` when behavior or shared utilities change.
- Run `npm run lint` when touching code style or React/TypeScript source broadly.
- For Android generation changes, run `npm run android:prepare`.
- Do not run Android builds just to check changes. Prefer static checks, `npm run android:prepare`, targeted Gradle compile tasks, and adb-based inspection on a USB-connected phone when available. Only run `npm run android:build` / release builds when an APK artifact is needed or the user explicitly asks for a build.

If a command cannot be run, state exactly what was not verified and why.

## Commit & Pull Request Guidelines
Keep commits focused and descriptive. Use short imperative subjects such as `Fix Android debug launch package` or conventional prefixes like `fix:`, `feat:`, and `chore:` if the surrounding history uses them.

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
