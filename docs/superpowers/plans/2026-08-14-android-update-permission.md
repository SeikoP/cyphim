# Android Update Permission Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Android updates reliably present a user-triggered special-access flow, resume after permission is granted, and launch Android's APK confirmation without pretending CyPhim can silently install.

**Architecture:** Simplify the TypeScript orchestrator so download/verification ends in `ready`; installation begins only from an explicit UI action. Extend the native installer with resolvable Settings fallbacks, remove the privileged silent-install branch, and keep permission-resume state isolated from the desktop updater.

**Tech Stack:** React 18, TypeScript 5.6, Vitest, Tauri 2 mobile plugin bridge, Kotlin, Android `PackageInstaller` and `Settings` intents.

## Global Constraints

- Keep `android.permission.REQUEST_INSTALL_PACKAGES` in the durable overlay manifest.
- Remove `android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION` and all silent-install capability branches.
- Require a user button press before opening special Settings.
- Recheck permission after resume and do not repeatedly reopen Settings after denial.
- Native changes must be made in `src-tauri/android/`, never only in generated output.
- Run GitNexus upstream impact before every existing symbol edit and warn on HIGH/CRITICAL risk.
- Run GitNexus change detection before every implementation commit.

---

### Task 1: Specify the user-triggered TypeScript update flow

**Files:**
- Modify: `src/runtime/updates/android-update-orchestrator.test.ts`
- Modify: `src/runtime/updates/app-updates-android.test.ts`
- Modify: `src/components/AppUpdatePrompt.test.tsx`
- Modify: `src/AppShell.test.tsx`

**Interfaces:**
- Produces: `autoDownloadAndroidUpdate(...): Promise<{ downloadId: string }>`.
- Produces: `requestAndroidUpdateInstall(...): Promise<"installing" | "permission-required">`.

- [ ] **Step 1: Run impact analysis**

Run upstream impact for `autoDownloadAndroidUpdate`, `requestAndroidUpdateInstall`, `openAndroidUpdateDownload`, and `AppUpdatePrompt`. Record the prompt, settings page, bootstrap, and native-client callers.

- [ ] **Step 2: Write failing orchestrator tests**

```ts
it("stops at ready without checking silent-install capability", async () => {
  const client = createClient({ statuses: [readyStatus] });
  const result = await autoDownloadAndroidUpdate(manifest, vi.fn(), { client, pollIntervalMs: 0 });
  expect(result).toEqual({ downloadId: "download-1" });
  expect(client.getInstallCapability).not.toHaveBeenCalled();
  expect(client.installDownloadedUpdate).not.toHaveBeenCalled();
});
```

- [ ] **Step 3: Write failing application-state tests**

```ts
it("waits in ready until the Android user presses install", async () => {
  await checkForAppUpdate(config);
  expect(getAppUpdateStatus().phase).toBe("ready");
  expect(mocks.requestInstall).not.toHaveBeenCalled();
});

it("rechecks once after returning from special settings", async () => {
  mocks.requestInstall.mockResolvedValueOnce("permission-required");
  mocks.retryInstall.mockResolvedValueOnce("installing");
  await checkForAppUpdate(config);
  await openAndroidUpdateDownload();
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(getAppUpdateStatus().phase).toBe("installing"));
  expect(mocks.retryInstall).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 4: Write failing Android prompt visibility/action tests**

Render the Android shell with the updater in `ready`, assert the prompt is present, click `Cho phép và cài đặt`, and assert `openAndroidUpdateDownload` is called once.

- [ ] **Step 5: Run tests and verify RED**

Run: `pnpm test -- src/runtime/updates/android-update-orchestrator.test.ts src/runtime/updates/app-updates-android.test.ts src/components/AppUpdatePrompt.test.tsx src/AppShell.test.tsx`

Expected: failures show automatic permission/install behavior and the Android shell's hidden prompt.

---

### Task 2: Implement native special-settings fallbacks

**Files:**
- Modify: `src-tauri/android/java/com/cyphim/app/AndroidUpdateInstaller.kt`
- Modify: `src-tauri/android/java/com/cyphim/app/AndroidUpdaterPlugin.kt`
- Modify: `src-tauri/android/AndroidManifest.xml`
- Modify: `src-tauri/src/android_updater.rs`
- Modify: `src/runtime/updates/android-update-types.ts`
- Modify: `src/runtime/updates/android-update-client.ts`
- Modify: `src/runtime/updates/android-update-client.test.ts`
- Modify: `src/runtime/updates/android-native-updater-contract.test.ts`

**Interfaces:**
- Produces: `AndroidInstallCapability { canRequestPackageInstalls: boolean; permissionSettingsTarget: "app-source" | "unknown-sources" | "app-details" }`.
- Produces: `openInstallPermissionSettings(): Promise<PermissionSettingsTarget>`.

- [ ] **Step 1: Run impact analysis for native bridge symbols**

Run upstream impact for `AndroidUpdateInstaller`, `getInstallCapability`, `openInstallPermissionSettings`, and `AndroidInstallCapability`.

- [ ] **Step 2: Write failing native contract assertions**

```ts
expect(manifest).toContain("android.permission.REQUEST_INSTALL_PACKAGES");
expect(manifest).not.toContain("android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION");
expect(installer).toContain("Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES");
expect(installer.match(/Settings\.ACTION_MANAGE_UNKNOWN_APP_SOURCES/g)).toHaveLength(2);
expect(installer).toContain("Settings.ACTION_APPLICATION_DETAILS_SETTINGS");
expect(installer).toContain("resolveActivity");
```

- [ ] **Step 3: Run the native contract test and verify RED**

Run: `pnpm test -- src/runtime/updates/android-native-updater-contract.test.ts src/runtime/updates/android-update-client.test.ts`

- [ ] **Step 4: Implement ordered Settings intent resolution**

In Kotlin, build candidates and select the first resolvable intent:

```kotlin
private fun permissionSettingsCandidates(activity: Activity): List<Pair<String, Intent>> = listOf(
  "app-source" to Intent(
    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
    Uri.parse("package:${activity.packageName}"),
  ),
  "unknown-sources" to Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES),
  "app-details" to Intent(
    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
    Uri.parse("package:${activity.packageName}"),
  ),
)

private fun resolvePermissionSettings(activity: Activity): Pair<String, Intent> =
  permissionSettingsCandidates(activity).firstOrNull { (_, intent) ->
    intent.resolveActivity(activity.packageManager) != null
  } ?: throw IllegalStateException("Thiết bị không có màn hình cài đặt quyền cài APK.")
```

Open the selected intent on the UI thread and return its target string through Kotlin → Rust → TypeScript.

- [ ] **Step 5: Remove silent-install declarations and capability**

Delete `canAttemptSilentInstall`, `Manifest.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION`, `setRequireUserAction(USER_ACTION_NOT_REQUIRED)`, and the manifest permission. Let `PackageInstaller` request normal user confirmation.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run: `pnpm test -- src/runtime/updates/android-native-updater-contract.test.ts src/runtime/updates/android-update-client.test.ts`

- [ ] **Step 7: Detect changes and commit**

Run GitNexus change detection and verify the bridge changes are confined to Android update capability/settings/install flows, then:

```bash
git add src-tauri/android src-tauri/src/android_updater.rs src/runtime/updates
git commit -m "fix: open Android update permission settings reliably"
```

---

### Task 3: Simplify the orchestrator and permission-resume state

**Files:**
- Modify: `src/runtime/updates/android-update-orchestrator.ts`
- Create: `src/runtime/updates/android-permission-resume.ts`
- Create: `src/runtime/updates/android-permission-resume.test.ts`
- Modify: `src/runtime/updates/app-updates.ts`
- Modify: `src/runtime/updates/app-updates-android.test.ts`

**Interfaces:**
- Produces: `subscribeAndroidPermissionResume(resume): () => void` in a focused module.
- Preserves: `openAndroidUpdateDownload(): Promise<void>` for UI callers.

- [ ] **Step 1: Run impact analysis for update state symbols**

Run upstream impact for `setUpdateState`, `subscribeAndroidPermissionResume`, and `openAndroidUpdateDownload`. The current `app-updates.ts` is over 400 lines, so extract the touched resume responsibility rather than adding more logic.

- [ ] **Step 2: Add a focused resume-listener test**

```ts
it("fires once when the app becomes visible again", () => {
  const resume = vi.fn();
  subscribeAndroidPermissionResume(resume);
  window.dispatchEvent(new Event("focus"));
  window.dispatchEvent(new Event("pageshow"));
  expect(resume).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 3: Make download finish in `ready`**

Remove capability checking and auto-install from `autoDownloadAndroidUpdate`. In `downloadAndroidUpdate`, set `phase: "ready"` and do not call `autoRequestAndroidUpdatePermission`.

- [ ] **Step 4: Keep explicit install and one-shot resume behavior**

`openAndroidUpdateDownload` calls `requestAndroidUpdateInstall` only after the UI action. If permission is required, subscribe once. On return, `retryAndroidUpdateInstall` rechecks capability; granted transitions to `installing`, denied stays `permission-required` without reopening Settings.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run: `pnpm test -- src/runtime/updates/android-update-orchestrator.test.ts src/runtime/updates/android-permission-resume.test.ts src/runtime/updates/app-updates-android.test.ts`

- [ ] **Step 6: Detect changes and commit**

```bash
git add src/runtime/updates
git commit -m "fix: require user action for Android updates"
```

Run GitNexus change detection immediately before the commit.

---

### Task 4: Show a usable update prompt on Android

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/AppShell.test.tsx`
- Modify: `src/components/AppUpdatePrompt.tsx`
- Modify: `src/components/AppUpdatePrompt.test.tsx`
- Modify: `src/components/AppVersionSection.tsx`
- Modify: `src/components/AppVersionSection.test.tsx`

**Interfaces:**
- Consumes: shared `AppUpdateState` and `openAndroidUpdateDownload`.
- Produces: Android-visible prompt and consistent action copy.

- [ ] **Step 1: Run impact analysis for the shell and prompt**

Run upstream impact for `AppShell`, `AppUpdatePrompt`, and `AppVersionSection`.

- [ ] **Step 2: Render the prompt for Android**

Replace the desktop-only gate:

```tsx
<AppUpdatePrompt />
```

Keep Android positioning above the bottom navigation. The component itself already returns `null` outside active phases.

- [ ] **Step 3: Use permission-specific labels**

For `ready`, show `Cho phép và cài đặt`; the action installs immediately when access is already granted or opens special Settings otherwise. For `permission-required`, show `Mở cài đặt quyền` and explain that the switch is under special access, not the normal permission list.

- [ ] **Step 4: Run UI tests and verify GREEN**

Run: `pnpm test -- src/AppShell.test.tsx src/components/AppUpdatePrompt.test.tsx src/components/AppVersionSection.test.tsx`

- [ ] **Step 5: Detect changes and commit**

```bash
git add src/App.tsx src/AppShell.test.tsx src/components/AppUpdatePrompt* src/components/AppVersionSection*
git commit -m "fix: expose Android update install action"
```

Run GitNexus change detection immediately before the commit.

---

### Task 5: Reproduce and verify native Android output

**Files:**
- Generated verification only under `src-tauri/gen/android/`; do not commit it.

- [ ] **Step 1: Run frontend and contract verification**

```bash
pnpm run typecheck
pnpm test
pnpm run lint
pnpm run vite:build
```

- [ ] **Step 2: Prepare Android generated output**

Run: `pnpm run android:prepare`

Expected: overlay sync succeeds and generated `app/src/main/AndroidManifest.xml` contains `REQUEST_INSTALL_PACKAGES` but not `UPDATE_PACKAGES_WITHOUT_USER_ACTION`.

- [ ] **Step 3: Run a targeted Gradle check**

From `src-tauri/gen/android`, run the available release/debug manifest processing and Kotlin compile tasks, for example:

```powershell
.\gradlew.bat :app:processArm64ReleaseMainManifest :app:compileArm64ReleaseKotlin
```

Use `gradlew tasks` to select the exact generated variant name if it differs. Do not run a full release build unless an APK artefact is requested.

- [ ] **Step 4: Verify on USB when available**

Reinstall the debug app, trigger a newer manifest, tap the updater action, confirm the package-specific special-access screen opens, grant access, return, and confirm Android presents the package installer. Record device/Android version and any step that cannot be run.

- [ ] **Step 5: Final scope check**

Run GitNexus change detection against `main`, inspect `git status --short`, and confirm generated output is untracked/ignored and no provider/cache code changed in this plan.
