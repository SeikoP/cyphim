# Remove OPhim, Complete Android Updates, and Refresh Discovery Data

## Goal

Remove OPhim completely from CyPhim, make the Android self-update flow reliably guide users through the special install permission and APK confirmation, and ensure Discovery always fetches current movie metadata while retaining normal image caching.

## Scope

This change covers three related application-maintenance outcomes:

1. PhimAPI becomes the only movie catalog, search, detail, and playback metadata provider.
2. Android updates use an explicit foreground user action to open the special install-source permission and continue installation after the user returns.
3. Discovery no longer stores or serves cached movie/search snapshots; only poster and thumbnail responses may be cached by the WebView or browser HTTP cache.

The change does not redesign Discovery, change watch-history conflict policy, alter playback progress identity, or add another movie provider.

## OPhim Removal

### Provider behavior

- Delete all OPhim HTTP clients, base URL candidates, response parsers, image URL normalization, counterpart lookup, result merging, source priority, and fallback behavior.
- Fetch catalog lists, taxonomy, search results, actor results, movie details, and episode data from PhimAPI only.
- A PhimAPI failure must surface through the existing error UI; it must not silently fall back to OPhim or stale Discovery movie data.
- Preserve generic episode/server selection behavior when PhimAPI returns multiple servers. Provider-specific merge behavior is removed.

### Types and naming

- Replace `OPhimListType`, `OPhimBrowseFilters`, `OPhimSortField`, and `OPhimSortType` with provider-neutral catalog names.
- Remove `ophim` from `MovieSourceId` and delete source-reference structures that only exist to merge PhimAPI with OPhim when they are no longer needed by a caller.
- Rename active cache keys, settings labels, runtime configuration fields, comments, and UI copy that incorrectly describe catalog data as OPhim data.

### Repository cleanup

- Remove `VITE_OPHIM_BASE_URL` from environment examples and release/staging workflows.
- Remove the OPhim Android probe script and its package command.
- Remove OPhim-specific runtime cache scopes and storage-policy descriptions.
- Update active tests, fixtures, operating documentation, and repository guidance so no supported workflow depends on OPhim.
- Historical design documents may be retained only when clearly historical and not referenced by current commands or architecture. Active code, configuration, tests, UI copy, and operational documentation must contain no OPhim dependency.

## Discovery Data and Image Caching

### Data flow

Every Discovery route or filter change performs a fresh service request for movie metadata. The page may keep the result in React state for the lifetime of the mounted view, but it must not read or write catalog snapshots or search result arrays in persistent storage.

The following persistent caches are removed from the Discovery flow:

- browse snapshots keyed by list, page, filter, category, country, actor, or keyword;
- Android search result arrays;
- quick-browse movie-result warming.

Loading state begins when a request starts. A failed request shows the existing error state rather than returning a previous movie list.

### Image behavior

Poster and thumbnail elements continue using their resolved remote URLs. The WebView/browser HTTP cache remains responsible for reusing image bytes according to response headers. The application does not serialize movie objects merely to retain their image URLs.

Quick-browse interactions do not prefetch movie metadata. A dedicated image Cache Storage layer is not added because the existing HTTP cache already meets the requested image-only behavior without introducing cache invalidation or opaque-response handling.

### Legacy cache cleanup

On upgrade, obsolete Discovery and Android search cache prefixes are removed once so old snapshots cannot be served by an older code path. General cache-clearing controls are renamed around current data sources rather than OPhim.

## Android Update Flow

### Root cause addressed

The released Android APK already declares `android.permission.REQUEST_INSTALL_PACKAGES`. This permission is special access and does not appear in Android's normal runtime-permission list. The current UI also hides the global update prompt on Android and attempts to open Settings after a background download, which is unreliable under Android background-activity restrictions.

`android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION` does not give a normal sideloaded application silent-install privileges. CyPhim must expect Android to require user confirmation.

### State flow

1. CyPhim checks the native installed version and downloads the newer APK.
2. Native code verifies size, SHA-256, package identity, signing certificate compatibility, and version ordering.
3. The app enters `ready` and displays an Android update prompt in the foreground.
4. The user taps `Cho phép và cài đặt`.
5. If install-source access is disabled, CyPhim opens `Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES` for its exact package and enters `permission-required`.
6. When the app resumes, it rechecks `canRequestPackageInstalls()`.
7. If permission is granted, CyPhim commits the verified APK through `PackageInstaller` and Android shows its installation confirmation.
8. If permission remains disabled, the prompt stays visible and explains where this special access is located. It does not repeatedly reopen Settings.
9. If the package-specific Settings intent is unavailable, CyPhim falls back to the general unknown-app-source settings page; if that is also unavailable, it opens the application details page with manual instructions.

The downloaded APK identity remains available for the current application process through the permission round trip. If the process is killed, the app rechecks for an update and downloads/verifies again rather than trusting an untracked file.

### Native responsibilities

- Report whether package-specific install access is granted.
- Report which permission-settings destination is available.
- Open the most specific supported Settings destination on the UI thread.
- Commit only an already verified APK and surface install-session failures.
- Remove the ineffective silent-install capability and permission declaration.

### React responsibilities

- Show the update prompt on Android in `ready`, `permission-required`, `installing`, and error-recovery states.
- Require an explicit button press before navigating to special Settings.
- Subscribe to resume/focus only while waiting for the user to return from Settings.
- Recheck permission once per return and continue installation only when granted.
- Keep settings-page controls and the global prompt consistent with the same update state.

## Error Handling

- Invalid update manifests, download failures, checksum/signature/package mismatches, unavailable Settings activities, denied permission, and `PackageInstaller` failures each produce a user-facing Vietnamese message.
- Denying special access is not treated as a terminal updater error. The verified APK remains ready and the permission action can be retried.
- OPhim removal must not convert PhimAPI network failures into empty successful results.
- Discovery ignores results from cancelled or superseded requests so rapid filter changes cannot overwrite the newest view.

## Testing

### OPhim removal

- Service tests assert that catalog, search, actor, taxonomy, detail, and episode requests use PhimAPI endpoints only.
- Typecheck and a repository audit assert that active source/configuration/automation no longer contains OPhim endpoints, environment keys, cache scopes, or provider branches.
- Generic playback server tests use provider-neutral or PhimAPI fixtures.

### Discovery

- A regression test seeds the old Discovery snapshot key, renders the page, and proves a fresh API result replaces it.
- Search and browse tests prove persistent movie snapshots are neither read nor written.
- Quick-browse tests prove navigation no longer warms movie-result caches.
- Existing poster fallback behavior remains covered.

### Android updater

- Orchestrator tests cover granted and missing install-source access.
- UI tests prove the Android prompt is visible when an APK is ready and that its button initiates the permission flow.
- Resume tests cover granted, denied, and repeated-return behavior.
- Native contract tests assert `REQUEST_INSTALL_PACKAGES`, receiver registration, Settings fallbacks, and removal of the ineffective silent-install permission.
- `pnpm run android:prepare` must reproduce the overlay in generated output, followed by a targeted Gradle manifest/resource/compile task when the local Android toolchain is available.

## Verification and Delivery

Run focused tests first, then `pnpm run typecheck`, `pnpm test`, and `pnpm run lint`. Run `pnpm run android:prepare` for native/overlay changes and inspect the merged manifest. When a USB Android device is available, reinstall the debug APK before testing the permission Settings round trip because native manifest and Kotlin changes cannot hot-reload.

The implementation is delivered in focused commits and pushed only after the complete requested change passes available verification. Any unavailable Android build or device verification is reported explicitly.
