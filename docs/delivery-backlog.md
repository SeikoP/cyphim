# CyPhim Delivery Backlog

## Priority Model
- `P0`: blocks stability or daily usability
- `P1`: required for public beta or v1
- `P2`: valuable differentiation after the core is stable

## Q1 Backlog

### P0
- Audit current playback flow and document the source of truth for player state
- Define a single frontend-to-Tauri media control contract
- Persist last-opened media and playback position
- Add user-visible error states for load failure and playback failure
- Instrument app launch, media open, playback start, playback failure, and resume events
- Add crash reporting integration

### P1
- Add basic subtitle support or normalize the existing implementation
- Add a release checklist for Android and desktop
- Add CI gates for typecheck, lint, and tests

## Q2 Backlog

### P0
- Add recent items and watch history
- Add favorites
- Add import/open onboarding and empty states
- Add subtitle and audio track selection

### P1
- Add simple collections or playlists
- Add telemetry dashboard for playback success and session basics
- Align open/import/resume behavior across desktop and Android

## Q3 Backlog

### P1
- Add playback speed presets
- Add subtitle offset
- Add audio delay
- Add watch status
- Add library filtering and sorting

### P2
- Add A-B repeat
- Add advanced shortcuts or gesture customization
- Optimize large-library performance

## Q4 Backlog

### P0
- Close platform lifecycle and permissions gaps
- Add release-channel and rollback discipline
- Finalize v1 exit criteria with measurable stability thresholds

### P1
- Version persisted settings or local data
- Polish settings and repeated-user shortcuts
- Remove low-value incomplete work before release

## Ownership Model
- Frontend: React UI, local state, library screens, settings, onboarding
- Native/platform: Tauri bridge, filesystem access, Android lifecycle, platform capabilities
- Quality/release: CI, smoke checks, telemetry dashboards, release checklist

## Acceptance Rules
- No new power-user feature ships if it regresses core playback stability
- Android and desktop must remain aligned for open, play, pause, seek, resume, and error recovery
- Every shipped milestone must have telemetry for its primary user flow
