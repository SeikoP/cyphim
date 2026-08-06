# Desktop Titlebar and Player Flow Design

## Summary

This change improves the desktop app chrome and tightens episode switching behavior without changing Android app chrome. Desktop gets a more native, premium titlebar by merging the current desktop header responsibilities into the titlebar area. Player flows get a faster next-episode transition, a visible next-episode action near the progress controls, and Android WebView episode switching that stays in fullscreen landscape.

## Goals

- Make the desktop titlebar match CyPhim's dark cinema UI and feel more like a native desktop app.
- Reduce empty vertical space at the top of desktop pages by merging the desktop `Header` into the titlebar.
- Keep Android compact header and bottom navigation unchanged.
- Change autoplay next-episode delay from 15 seconds to 5 seconds.
- Add a next-episode button in the player overlay on the right side above the progress bar.
- Keep Android fullscreen WebView playback in place when switching episodes from the in-player episode selector.

## Non-Goals

- Do not redesign Android compact navigation or bottom tabs.
- Do not change route structure, search result behavior, account behavior, notification feed semantics, or watch-history merge policy.
- Do not introduce a new local-first watch-history fallback.
- Do not replace the WebView/embed playback strategy.
- Do not edit generated Android output as the durable source of the fix.

## Current Context

- `src/App.tsx` renders `Header` unless route chrome hides it.
- `src/components/Header.tsx` currently owns desktop nav, search command button, notifications, account menu, shortcut menu, Android header, and Android bottom nav.
- `src/lib/app-chrome.ts` controls whether the header and Android bottom nav appear for a route.
- `src/pages/PlayerPage.tsx` renders desktop and Android player overlays and wires `jumpToEpisode`.
- `src/pages/player-runtime/usePlaybackRuntime.ts` owns autoplay countdown, next-episode state, fullscreen state, and `jumpToEpisode`.
- `src/features/player/components/PlayerOptionsPanel.tsx` closes the compact Android sheet after changing episode/server/source.
- `src/services/user-settings.ts` defaults `autoplay_countdown_seconds` to 15 today.
- `src/types/movie.ts` already allows `AutoplayCountdownSeconds` values of `5 | 10 | 15`.

## Design

### 1. Desktop Titlebar

Desktop should use a single merged app-chrome row instead of a separate titlebar plus header-like top area. The desktop titlebar should contain:

- CyPhim logo and brand.
- Primary desktop nav: Home, default catalog/discover, History, Watchlist, Downloads or other existing desktop destinations already exposed by `Header`.
- Compact search command button labelled like `Tìm kiếm` with `Ctrl+K` hint.
- Notification button with unread/download/new-episode badge behavior preserved.
- Account button/menu with current sign-in/sign-out behavior preserved.
- Shortcuts/help entry if it remains present in the current desktop header.
- Native window drag region and window controls arranged so interactive elements remain clickable.

Implementation should keep Android compact rendering paths separate. The existing Android header and bottom nav should remain as-is unless a shared extraction is required to avoid duplication.

Recommended structure:

- Split desktop chrome concerns from `Header.tsx` if the patch would push the file further beyond maintainable size.
- Preserve existing notification feed and account menu data logic, but render desktop controls in the new titlebar layout.
- Use existing `cp-nav-pill`, notification, account, and shortcut styles where practical.
- Add focused CSS for a premium titlebar surface: dark translucent surface, subtle border, compact height, stable button sizing, no oversized hero-like treatment.

Acceptance criteria:

- Desktop pages show one compact merged titlebar/header area.
- Android compact pages look and behave like before.
- Search opens the existing `/tim-kiem` flow or current `Ctrl+K` behavior.
- Notification/account/shortcut overlays still open, close, focus-trap, and route correctly.
- Player routes that intentionally hide header still hide the desktop titlebar.

### 2. Autoplay Countdown and Next-Episode Button

Autoplay countdown should default to 5 seconds. Existing settings values of 10 or 15 remain valid, but new/default normalized settings should prefer 5.

The player overlay should expose a next-episode action when `nextEpisode` or a resolvable next playable episode exists:

- Position: right side, directly above the progress bar area.
- Label: concise Vietnamese copy such as `Tập sau` or `Chuyển tập`.
- During ended/autoplay countdown, the action should become more prominent and show the countdown context.
- On click, call `jumpToEpisode(nextEpisode, currentServer.name)` immediately and clear countdown state.
- Hide when there is no playable next episode.

Acceptance criteria:

- End-of-episode autoplay starts at 5 seconds by default.
- Clicking the button switches to the next playable episode immediately.
- Countdown cancellation still prevents automatic switching.
- The button does not overlap progress, time labels, or player controls on desktop and Android compact layouts.

### 3. Android WebView Fullscreen Episode Switching

When Android compact playback is in fullscreen/WebView landscape and the user selects another episode from the in-player sheet:

- Keep fullscreen state active.
- Keep the app in the current fullscreen landscape player surface.
- Close the episode sheet after the selection.
- Switch only the active episode/source inside the existing player route/runtime.
- Do not return to the non-fullscreen player layout.
- Do not require the user to re-enter fullscreen after changing episode.

This behavior applies to Android compact player episode switching only. It should not alter desktop theater/fullscreen behavior except where shared code needs to avoid regressions.

Acceptance criteria:

- In Android fullscreen WebView, selecting a different episode closes the sheet and remains fullscreen.
- The player navigates/updates to the selected episode without showing the normal non-fullscreen player page.
- Back behavior remains: first exits fullscreen when fullscreen is active, otherwise follows existing Android navigation fallback.

## Data Flow

1. `usePlaybackRuntime` resolves `currentServer`, current episode index, next playable episode, countdown state, and fullscreen state.
2. `PlayerPage` passes the next episode and switch handler into desktop/Android overlays.
3. The overlay renders the right-side next-episode button above the progress bar when a playable next episode exists.
4. Clicking the button invokes `jumpToEpisode`, clears autoplay countdown, and preserves fullscreen state when the current platform is Android compact fullscreen.
5. Android compact episode sheet selection uses the same `jumpToEpisode` path and closes the sheet after the click.

## Error Handling

- If there is no playable next episode, hide the action instead of showing a disabled dead-end button.
- If episode source resolution fails after switching, keep existing player error/recovery UI.
- If fullscreen preservation fails on Android due to browser/WebView limits, keep the player page in the fullscreen-styled shell state and let existing fullscreen controller resync viewport.

## Testing Plan

- Add or update tests around user settings defaults and normalization so `autoplay_countdown_seconds` defaults to 5.
- Add or update player runtime/component tests for next-episode countdown and immediate switch action.
- Add or update Android player test coverage that selecting an episode in compact/fullscreen calls `jumpToEpisode`, closes the sheet, and does not force `isFullscreen` false.
- Run `pnpm run typecheck` for TypeScript-facing changes.
- Run focused Vitest tests for touched settings/player behavior, and `pnpm test` if shared runtime changes are broad.
- For visible desktop chrome changes, run the Vite app and verify desktop layout in browser. Use Android-specific checks only for shared player behavior; Android header itself should not change.

## Implementation Notes

- Before editing functions/classes/methods, run GitNexus impact analysis for the target symbol and warn on HIGH or CRITICAL risk.
- Keep changes scoped. Do not combine this with unrelated visual redesign or sync policy changes.
- Avoid pushing `Header.tsx` further into multi-responsibility code if the titlebar merge can be done with a small extracted desktop chrome component.
- Preserve existing user edits and generated artifacts.
- Before committing implementation changes, run `gitnexus_detect_changes()`.
