# Release Optimization and Android Updater Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rút ngắn GitHub Release và cung cấp Android updater native có thể kiểm tra, tự tải, xác minh và cài bản ARM64 mới với system-confirmation fallback.

**Architecture:** Release CI chỉ tạo NSIS và ARM64 với Rust/Gradle cache ổn định. Android update network/download/install chạy trong một Tauri mobile plugin Kotlin, Rust chỉ làm typed bridge, còn TypeScript giữ state/UI orchestration và không dùng WebView fetch cho manifest.

**Tech Stack:** GitHub Actions YAML, Tauri 2, React 18, TypeScript/Vitest, Rust, Kotlin/Android PackageInstaller, adb.

## Global Constraints

- Chỉ phát hành Windows NSIS `.exe` và Android `arm64-v8a`.
- Ghim Rust `1.97.1` cho cả desktop và Android release jobs.
- Không sửa `src-tauri/gen/android/` như source-of-truth; mọi native file nằm trong `src-tauri/android/`.
- APK chỉ được cài sau khi HTTPS, SHA-256, package name, version code và signing certificate hợp lệ.
- Silent self-update là best-effort; luôn xử lý `STATUS_PENDING_USER_ACTION`.
- Bản `1.2.3` cần cài thủ công một bản bootstrap updater-enabled trước khi các patch sau tự cập nhật.

---

### Task 1: Release workflow contract and artifact reduction

**Files:**
- Create: `src/runtime/release-workflow.test.ts`
- Modify: `.github/actions/build-desktop/action.yml`
- Modify: `.github/actions/build-android/action.yml`
- Modify: `.github/workflows/release.yml`

**Interfaces:**
- Consumes: existing `desktop:build`, `android:build:release`, release manifest generation.
- Produces: NSIS-only desktop assets, ARM64-only APK, pinned Rust and cache telemetry.

- [ ] **Step 1: Write failing workflow contract tests**

Create Vitest assertions that read the three YAML files and require `toolchain: "1.97.1"`, `--bundles nsis`, only `aarch64-linux-android`, `--target aarch64`, `gradle/actions/setup-gradle`, no MSI packaging/upload patterns, and Rust cache IDs.

- [ ] **Step 2: Verify RED**

Run: `pnpm test -- src/runtime/release-workflow.test.ts`

Expected: FAIL because stable Rust, MSI and ARMv7 remain and Gradle cache is absent.

- [ ] **Step 3: Apply minimal workflow changes**

Use these concrete command contracts:

```yaml
- name: Setup Rust
  uses: dtolnay/rust-toolchain@stable
  with:
    toolchain: "1.97.1"

- name: Rust cache
  id: rust-cache
  uses: swatinem/rust-cache@v2
```

Desktop build command:

```yaml
run: pnpm run desktop:build -- --bundles nsis
```

Android setup/build:

```yaml
- run: rustup target add aarch64-linux-android
- uses: gradle/actions/setup-gradle@v6
- run: pnpm run tauri -- android build --apk --ci --target aarch64
```

Remove MSI discovery/copy/download/Discord fields while preserving EXE signature validation and updater manifests.

- [ ] **Step 4: Verify GREEN**

Run: `pnpm test -- src/runtime/release-workflow.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add .github/actions/build-desktop/action.yml .github/actions/build-android/action.yml .github/workflows/release.yml src/runtime/release-workflow.test.ts
git commit -m "Optimize release build targets"
```

### Task 2: Typed Android updater client

**Files:**
- Create: `src/runtime/updates/android-update-client.ts`
- Create: `src/runtime/updates/android-update-client.test.ts`

**Interfaces:**
- Produces: `fetchAndroidUpdateManifest`, `startAndroidUpdateDownload`, `getAndroidUpdateDownloadStatus`, `installAndroidUpdate`, `getAndroidInstallCapability`, `openAndroidInstallSettings`, `discardAndroidUpdateDownload`.
- Consumes: Tauri `invoke` commands prefixed `plugin:android-updater|`.

- [ ] **Step 1: Write failing adapter tests**

Mock only `@tauri-apps/api/core.invoke`; assert exact command names and typed payload keys. Cover rejected native errors normalized to Vietnamese user-facing messages.

- [ ] **Step 2: Verify RED**

Run: `pnpm test -- src/runtime/updates/android-update-client.test.ts`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement the typed adapter**

Define these minimum types:

```ts
export interface AndroidNativeManifest {
  version: string;
  notes: string;
  pubDate: string;
  releaseUrl: string;
  apkUrl: string;
  sha256: string;
}

export interface AndroidDownloadStatus {
  id: string;
  phase: "downloading" | "verifying" | "ready" | "error";
  downloadedBytes: number;
  totalBytes: number;
  errorMessage: string;
}

export interface AndroidInstallCapability {
  canRequestPackageInstalls: boolean;
  canAttemptSilentInstall: boolean;
}
```

Keep every exported function as a thin invoke wrapper; no UI state in this file.

- [ ] **Step 4: Verify GREEN**

Run: `pnpm test -- src/runtime/updates/android-update-client.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/runtime/updates/android-update-client.ts src/runtime/updates/android-update-client.test.ts
git commit -m "Add Android updater client"
```

### Task 3: Android update state machine and regression fix

**Files:**
- Modify: `src/runtime/updates/app-updates.ts`
- Modify: `src/runtime/updates/app-updates.test.ts`
- Modify: `src/components/AppUpdatePrompt.tsx`
- Modify: `src/components/AppVersionSection.tsx`
- Modify: `src/components/AppVersionSection.test.tsx`

**Interfaces:**
- Consumes: Task 2 adapter.
- Produces: phases `downloading`, `verifying`, `permission-required`, `ready-to-install`, `installing`; automatic Android download and retry/install actions.

- [ ] **Step 1: Add failing behavior tests**

Cover:

```ts
it("uses native manifest fetch instead of WebView fetch on Android")
it("starts one automatic download when a newer Android version exists")
it("publishes download progress without duplicate downloads")
it("moves to permission-required when unknown-source access is missing")
it("installs a verified download and preserves manual release fallback")
```

Component tests must assert progress copy, permission action and retry action.

- [ ] **Step 2: Verify RED**

Run: `pnpm test -- src/runtime/updates/app-updates.test.ts src/components/AppVersionSection.test.tsx`

Expected: FAIL on missing phases/native actions.

- [ ] **Step 3: Implement minimal orchestration**

Replace Android `fetch(ANDROID_MANIFEST_URL)` with `fetchAndroidUpdateManifest`. Add a single in-flight download guard, bounded status polling, automatic download after `available`, checksum-error propagation, permission continuation on app focus, and manual release fallback. Keep desktop functions unchanged.

- [ ] **Step 4: Verify GREEN**

Run: `pnpm test -- src/runtime/updates/app-updates.test.ts src/components/AppVersionSection.test.tsx`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add src/runtime/updates/app-updates.ts src/runtime/updates/app-updates.test.ts src/components/AppUpdatePrompt.tsx src/components/AppVersionSection.tsx src/components/AppVersionSection.test.tsx
git commit -m "Complete Android update state flow"
```

### Task 4: Native Android download and install plugin

**Files:**
- Create: `src-tauri/android/java/com/cyphim/app/AndroidUpdaterPlugin.kt`
- Create: `src-tauri/android/java/com/cyphim/app/AndroidUpdateModels.kt`
- Create: `src-tauri/android/java/com/cyphim/app/AndroidUpdateVerifier.kt`
- Modify: `src-tauri/android/AndroidManifest.xml`
- Modify: `src-tauri/src/lib.rs`
- Create: `src/runtime/android-updater-overlay.test.ts`

**Interfaces:**
- Consumes: command/payload contracts from Task 2.
- Produces: registered Tauri plugin `android-updater` and secure native implementation.

- [ ] **Step 1: Write failing durable-overlay tests**

Assert the overlay contains `REQUEST_INSTALL_PACKAGES`, `UPDATE_PACKAGES_WITHOUT_USER_ACTION`, `@TauriPlugin`, all seven `@Command` names, `PackageInstaller.Session`, `USER_ACTION_NOT_REQUIRED`, SHA-256, package/signature verification, HTTPS redirect checks, and that Rust registers `AndroidUpdaterPlugin`.

- [ ] **Step 2: Verify RED**

Run: `pnpm test -- src/runtime/android-updater-overlay.test.ts`

Expected: FAIL because native updater files and permissions are absent.

- [ ] **Step 3: Run mandatory GitNexus impact checks**

Run upstream impact for `run`, the new plugin registration neighbor, `checkAndroidUpdate`, `checkForAppUpdate`, `AppVersionSection`, and every existing symbol modified. Stop and report before editing if risk is HIGH/CRITICAL; then keep the patch limited to listed callers.

- [ ] **Step 4: Implement Kotlin plugin and Rust bridge**

Implementation requirements:

- Native `HttpsURLConnection` with timeouts and at most five HTTPS redirects.
- App-specific `cacheDir/updates`; unique ID keyed by version and SHA-256.
- Stream download with bounded APK size and persisted status metadata.
- SHA-256 verification before ready state.
- `PackageManager.getPackageArchiveInfo` validates package name/version/signing certificate.
- `PackageInstaller.SessionParams(MODE_FULL_INSTALL)` with `USER_ACTION_NOT_REQUIRED` on API 31+.
- Commit receiver launches `Intent.EXTRA_INTENT` for `STATUS_PENDING_USER_ACTION`.
- Permission settings use `ACTION_MANAGE_UNKNOWN_APP_SOURCES` and package URI.
- Rust plugin builder owns only bridge structs/commands and is registered beside `immersive-mode`.

- [ ] **Step 5: Verify generated Android source and compile**

Run:

```powershell
pnpm run android:prepare
pnpm test -- src/runtime/android-updater-overlay.test.ts
```

Then run the narrowest generated Gradle Kotlin compile task discovered via `gradlew tasks`; expected exit code 0.

- [ ] **Step 6: Commit**

```powershell
git add src-tauri/android src-tauri/src/lib.rs src/runtime/android-updater-overlay.test.ts
git commit -m "Add native Android self updater"
```

### Task 5: Full local verification and release readiness

**Files:**
- Modify only files needed to fix verification failures within scope.

- [ ] **Step 1: Run focused and full checks**

```powershell
pnpm run typecheck
pnpm test
pnpm run lint
pnpm run vite:build
pnpm run android:prepare
```

Run a targeted generated Android Kotlin/resource compile and `cargo check --manifest-path src-tauri/Cargo.toml` where toolchain support permits.

- [ ] **Step 2: Verify live Android bootstrap behavior**

Use the connected `arm64-v8a` device. Install/relaunch the updater-enabled build when signing/package compatibility permits; confirm native manifest fetch no longer reports CORS and capture logcat evidence. Record the bootstrap limitation if the current signed `1.2.3` cannot be replaced locally.

- [ ] **Step 3: Run GitNexus scope validation**

Run `detect_changes(scope: "compare", base_ref: "main")`; review affected symbols/processes and fix unexpected scope.

- [ ] **Step 4: Commit verification fixes**

Commit only if Step 1-3 required scoped changes; use imperative English subject under 72 characters.

### Task 6: Push, run GitHub Release, monitor and repair

**Files:**
- Modify only scoped files required by remote failures.

- [ ] **Step 1: Pre-push verification**

Show branch, status, upstream and ahead count. Run fresh full verification and inspect all commits since `origin/main`.

- [ ] **Step 2: Push current branch**

Push `main` to its configured upstream without force.

- [ ] **Step 3: Dispatch release**

Run `gh workflow run release.yml -f bump=patch --ref main`, resolve the new run ID, and monitor with `gh run watch --exit-status`.

- [ ] **Step 4: Repair failures autonomously**

For each failure, inspect the first failing job/step and logs, reproduce narrowly, add a regression test where applicable, implement one root-cause fix, run verification, commit, push, then dispatch a new patch release only when required. Do not retry the same unchanged approach more than twice.

- [ ] **Step 5: Verify successful release assets**

Confirm the successful release contains EXE, EXE signature, one ARM64 APK, `latest.json`, `android-latest.json`, and `SHA256SUMS.txt`, with no MSI. Download/parse manifests and verify URLs/checksum against uploaded APK.

- [ ] **Step 6: Complete goal**

Mark the goal complete only after GitHub Actions release succeeds and all required assets/checks are verified.
