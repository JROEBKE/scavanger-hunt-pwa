# Incremental implementation plan

## Phase 1: Project foundation (first agent task)
- Set up minimal static project structure with vanilla JS, HTML, CSS, PWA manifest, service worker, placeholder German privacy/imprint pages, noindex tags and robots.txt.
- Add sample `race.config.json` with schema version, non-secret test data and explicit sample marker. Define JSON schema contract and validate it.
- Add English README with local serve instructions, limitations, testing, and GitHub Pages deployment caveats.
- Add MIT LICENSE and dependency audit note.
- Add test runner and automated unit tests for config validation and race ID mismatch. Do not implement full hunt yet.
- Run tests, show results, and stop for review.

## Phase 2: Admin and QR production
Desktop UI; editing, random secrets, hash commitments, consistent race export and one-QR-per-page printable PDF; validation and functional tests.

## Phase 3: Participant flow
START URL, camera scanner, local state, station log, timing, finish gate, max duration, reset, PNG; unit and functional tests.

## Phase 4: Offline and hardening
IndexedDB snapshot, service worker lifecycle, old-race continuation, no stale config, errors, accessibility, privacy review and automated offline tests.

## Phase 5: Real-device verification and release
Android/iOS manual scan and offline tests, QR print tests, license audit, deployment documentation, release checklist.
