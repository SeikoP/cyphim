# Android Fullscreen Back Orientation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the first Android Back event exit player fullscreen and restore portrait without navigating away or leaving the Activity locked in landscape.

**Architecture:** MainActivity intercepts the complete physical Back key cycle before WebView dispatch while native player fullscreen is active. A single native helper restores portrait and emits the existing WebView fullscreen-back event; the AndroidX back callback delegates to the same helper for gesture Back.

**Tech Stack:** Kotlin, Tauri 2 Android WebView, React/TypeScript, Vitest, adb.

## Global Constraints

- Preserve unrelated dirty worktree changes.
- Edit `src-tauri/android/` as the durable Android source and regenerate `src-tauri/gen/android/`.
- Do not use timing retries to repair orientation.
- The first Back exits fullscreen and stays on Player; the next Back navigates normally.

---

### Task 1: Native Back Key Policy

**Files:**
- Modify: `src/android-main-activity.test.ts`
- Modify: `src-tauri/android/java/com/cyphim/app/MainActivity.kt`

**Interfaces:**
- Consumes: `isPlayerImmersiveModeEnabled`, `setPlayerOrientationMode(mode: String)`, and the `cp:android-fullscreen-back` WebView event.
- Produces: early Back interception that consumes matching `ACTION_DOWN` and `ACTION_UP`.

- [ ] Add a failing source contract test requiring `dispatchKeyEvent`, a key-cycle consume flag, and shared fullscreen Back handling.
- [ ] Run `pnpm test -- --run src/android-main-activity.test.ts` and confirm the contract fails because early key interception is absent.
- [ ] Implement the minimal native handler: consume fullscreen Back on `ACTION_DOWN`, consume its matching `ACTION_UP`, restore portrait, and emit one WebView event.
- [ ] Run the focused test and confirm it passes.

### Task 2: Generated Android And Runtime Verification

**Files:**
- Generated verification target: `src-tauri/gen/android/app/src/main/java/com/cyphim/app/MainActivity.kt`

- [ ] Run `pnpm run android:prepare` and confirm the generated MainActivity matches the overlay.
- [ ] Run the focused fullscreen/Player/MainActivity Vitest suite.
- [ ] Run TypeScript typecheck.
- [ ] Reinstall with `pnpm run android:dev`.
- [ ] On the connected device, enter fullscreen, send one `adb shell input keyevent 4`, and verify Player remains active while orientation returns from landscape.
- [ ] Send a second Back and verify normal navigation.
- [ ] Run GitNexus `detect_changes` before any commit and commit only task files when Git identity is available.
