# Schnitzeljagd PWA: Requirements v1.0 (draft baseline)

## Purpose and scope
A free, privately operated MIT-licensed open-source QR scavenger hunt for invited individuals or teams sharing one device. Participants are anonymous. No participant data is transmitted to a server. One currently published race per deployment. Expected up to 20 stations, no hard station limit; descriptions max 250 characters each. Participant UI supports modern Android and iOS; administration is desktop-oriented.

## Deployment and configuration
- Static PWA on GitHub Pages or equivalent HTTPS hosting. Default `race.config.json` is committed to the repository and served as a static asset.
- Admin UI loads published config, edits names, descriptions and optional maximum duration, and generates a NEW race ID, secrets and QR codes. Station numbering is automatic. Default names: `Start`, `Station 1` ... `Ziel`. All station descriptions are shown after START.
- Admin produces a downloadable replacement `race.config.json` and a PDF with one QR per page. Operator manually commits/replaces JSON in GitHub to publish; button must not falsely imply automatic publishing. No separate JSON-export menu. A generated race must be published together with its matching printed QR set.
- Admin drafts can be stored locally; no server-side writes, accounts or admin authentication. Old versions are tracked by Git. Existing active participants retain local race snapshots.
- Public static config contains race ID, station metadata and cryptographic SHA-256 commitments, not raw station secrets. Each station QR contains its corresponding random secret. Start QR contains a URL and race ID; the race config is fetched when available and stored for offline use. Race mismatch must be rejected.
- QR printing and JSON download must use exactly the same generated race; do not regenerate secrets independently between downloads.

## Participant flow
- Scan START QR with normal phone camera to open app and automatically start timer on first valid START entry. No prior app launch required when online; offline requires app shell/config previously cached and is subject to device-specific URL opening behavior.
- Display station count, elapsed time, start timestamp, chronological scan log, section durations, all station names/descriptions and completed/pending statuses. Before start, when app is opened directly, show `Scanne den ersten QR-Code, um loszulegen.` with camera-scan button.
- Subsequent scans via built-in camera or normal camera app. First successful scan counts; duplicate scan is ignored; unknown/wrong-race QR shows German error and is not logged. Stations may be visited in any order. No enforced sequence or bonus stations.
- START, intermediate stations, FINISH are distinct. FINISH only completes if all intermediate stations have been visited; early finish rejected and must be rescanned later. Finishing displays total duration, section times and timestamps.
- Timer continues through browser closure, based on persisted start timestamp; auto-resume. Optional max duration: warning while running and final status `Zeitlimit überschritten`; do not stop timer.
- User can reset at any time, including before finishing, only after confirmation warning that progress/times will be lost. New run requires reset. Progress is tied to browser/device, no cross-device transfer.
- Local result PNG download/share, no central leaderboard, no result upload, no PDF result export.

## Data protection, legal and accessibility
- No login, tracking, analytics, cookies for tracking, external CDN, camera image persistence, GPS access, or participant data upload. Camera access only on active scan and stop stream after scanning. Local progress stored in IndexedDB; describe persistence and browser eviction limits.
- All views link to offline-accessible German `Datenschutz` and `Impressum`; content must be reviewed and operator details completed before publication. Include appropriate event safety note.
- HTML pages include `noindex,nofollow`; robots.txt aligned with noindex, no sitemap. Direct URL access remains possible. GitHub Pages may log visitor IP addresses.
- Accessibility target WCAG 2.2 AA; accessible status/error messages and sufficient contrast.
- MIT LICENSE, English README with overview, features, architecture, stack, model, QR, local setup, GitHub Pages deployment, configuration, offline, privacy/security, testing, limitations, contributing, license. THIRD_PARTY_NOTICES when applicable.

## Quality and acceptance
- Automated unit tests for ID creation, schema, SHA-256 proof, wrong race, duplicates, order-independent scanning, finish gate, timing, max duration, reset, persistence, corrupted configuration, PNG export logic.
- Automated functional tests for admin edit/generate/download, START, scan progress, duplicate/unknown/early finish, successful finish, restart/resume, reset confirmation, PNG export, offline after initial load, privacy links, noindex.
- Manual Android and iOS tests for normal-camera URL launch, integrated camera permissions, QR print readability, offline external QR launch, service worker update behavior. Record device/browser versions and outcomes.
- Graceful German errors for unavailable/denied camera, malformed QR/config, storage failures and export errors.

## Explicit exclusions
No server/database, account, online leaderboard, GPS validation, strong anti-cheat guarantees, multi-race deployment, cross-device transfer, ordered stations, puzzle/image feature, server-side admin publication, or English UI in v1.

## Open implementation decisions
- QR scanner/generator and PDF/PNG implementation libraries must be chosen with license audit and browser tests.
- Define race schema version, cache/update policy, conflict behavior when a new START is scanned during an active run, and exact offline first-run limitations before final implementation.
- Legal texts need operator-specific completion and review; MIT licensing of code does not settle event liability.
