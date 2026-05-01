# CyPhim 12-Month Product Roadmap

## Summary
CyPhim should focus on becoming a reliable media app for individual creators across desktop and Android. The core product bet is strong media playback first, followed by power-user features that make the app meaningfully better than a generic player.

Planning defaults:
- Audience: individual creators
- Platform strategy: desktop and Android in parallel
- Primary goal: platform stability first
- Core workflow: watching and managing media
- Differentiation: power-user playback and library features

## Success Metrics
- Crash-free sessions trend upward release over release
- Playback start success rate is measurable and improves
- Resume playback works consistently after app restart
- Import-to-play flow works without support for new users
- Power-user features are adopted by repeat users

## Q1: Stability Foundation
Goal: make the app dependable enough for daily internal use.

### Product
- Support dependable local file playback
- Support dependable network media playback where already feasible in the current stack
- Add resume playback for previously opened media
- Add clear media load and playback error states
- Ship basic subtitle support if not already present

### Engineering
- Establish a single playback core contract between React and Tauri
- Normalize player state shape: idle, loading, playing, paused, ended, error
- Persist recent media, playback position, and basic player preferences
- Add structured logging for app launch, media open, playback start, playback failure, and resume
- Add crash reporting and basic analytics plumbing

### Delivery
- Typecheck, lint, and test must run in CI
- Add Android prepare/build smoke verification to the release workflow
- Define a beta release checklist for desktop and Android

## Q2: Core User Workflow
Goal: let a new user import media and use the app end to end without help.

### Product
- Add recent items, watch history, favorites, and simple collections
- Add subtitle selection and audio track selection
- Add faster onboarding for first import/open
- Improve empty states and recovery guidance when media cannot load
- Keep core playback behavior aligned on desktop and Android

### Engineering
- Introduce a small local data layer for history, favorites, collections, and preferences
- Add analytics events for source import, subtitle change, track change, and playback completion
- Make import/open flows platform-aware without duplicating business logic

### Delivery
- Public beta checklist for onboarding, import, playback, resume, and history
- Baseline telemetry dashboards for crash rate, playback failures, and session length

## Q3: Power-User Differentiation
Goal: add advanced capabilities that justify choosing CyPhim over a basic player.

### Product
- Add filtering and sorting for the media library
- Add watch status management
- Add playback speed presets
- Add subtitle offset and audio delay controls
- Add A-B repeat and richer keyboard or gesture controls where platform-appropriate

### Engineering
- Optimize rendering and loading for larger libraries
- Add caching or background metadata strategies only where they directly improve perceived speed
- Keep advanced playback controls behind a coherent settings and preferences model

### Delivery
- Performance regression checks for large libraries and longer sessions
- Candidate v1 checklist for power-user scenarios

## Q4: v1 Hardening and Release
Goal: turn the product into a releasable v1 with measurable stability.

### Product
- Close platform gaps in file permissions, lifecycle handling, and playback recovery
- Polish settings, import flows, and repeated-user shortcuts
- Finalize the minimum v1 feature set and remove low-value experimental work

### Engineering
- Add release-channel discipline and a rollback path
- Version persisted settings and local data if needed
- Finalize operational dashboards for crash-free sessions, playback success, and retention basics

### Delivery
- Run a release readiness pass on Android and desktop
- Publish a v1 checklist with blockers, owners, and exit criteria

## Public Interfaces and Data Contracts
These are the main internal interfaces that should be stabilized while implementing the roadmap:
- `openMedia(source)`
- `resumeMedia(mediaId | source)`
- `setSubtitleTrack(trackId | off)`
- `setAudioTrack(trackId)`
- `seekTo(seconds)`
- `setPlaybackPreferences(preferences)`
- `getLibraryState()`

Suggested persisted domains:
- Recent media
- Playback history
- Favorites
- Collections
- Player preferences

## Test Plan
- Local media playback works for supported formats already in scope
- Network media playback failure states are visible and recoverable
- Resume playback restores the previous position after restart
- Subtitle and audio track changes persist correctly within a session
- Import/open flows work on desktop and Android
- History, favorites, and collections survive app restart
- Power-user controls do not regress core playback

## Non-Goals for This Roadmap
- Full media editing suite
- AI-first creation workflows
- Team collaboration or enterprise administration
