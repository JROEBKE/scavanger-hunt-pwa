# Schnitzeljagd PWA

**Status: Phase 3B participant experience.**

A privacy-first, static, open-source QR scavenger hunt PWA for invited participants. User-facing content is German; technical documentation and source code are English.

## Features

- Minimal static application shell with a PWA manifest and service worker
- German placeholder views for privacy and imprint information
- Versioned example `race.config.json`
- Config validation and race-ID mismatch validation
- `noindex,nofollow` HTML metadata and a restrictive `robots.txt`
- MIT license and dependency audit note
- Node.js built-in unit tests
- Phase 2A local draft management
- Phase 2B secure race generation, QR previews, JSON download and printable PDF export
- Phase 3A participant session engine, QR validation, timing, IndexedDB persistence and reset
- Phase 3B mobile participant dashboard, local camera scanning, scan history, PNG results and native sharing

## Architecture

The application uses static HTML, CSS, and vanilla JavaScript. Browser-native APIs are preferred. Participant progress remains in IndexedDB and is never sent to a server. The race is defined by a static `race.config.json`; public station entries contain SHA-256 commitments, not raw station secrets.

## Requirements

- A modern browser
- Node.js 18 or newer for tests and the optional local server

Phase 2B vendors MIT-licensed `qrcode-generator` locally in `vendor/`. Phase 3B vendors `jsQR` 1.4.0 as a local Apache-2.0 fallback for browsers without the native `BarcodeDetector` API. Neither library is loaded from a CDN.

PWA installation assets include standard and maskable PNG icons for 192-pixel and 512-pixel sizes.

## Local setup

From the repository root:

```powershell
npm run serve
```

Open `http://127.0.0.1:8080/`.

## Administration

Open `http://127.0.0.1:8080/admin.html` for the desktop-oriented administration interface.

Phase 2A allows administrators to load the published `race.config.json`, edit Start, intermediate and Ziel station names and descriptions, change the number of intermediate stations, set an optional maximum duration, and store local draft changes in browser storage.

The interface clearly distinguishes the published configuration from a locally edited draft. “Änderungen verwerfen” asks for confirmation before restoring the published configuration and removing unsaved and locally saved changes.

Use “Entwurf speichern” to explicitly persist current edits. “Entwurf laden” restores the saved browser draft, and “Änderungen verwerfen” asks for confirmation before removing it. The save-status indicator reports unsaved changes, successful saves, or save failures.

The editable race name is included in the local draft. When the browser is reopened, a saved draft is restored automatically. If the published `race.config.json` changed after the draft was created, the administration interface shows a German conflict warning and lets the operator continue editing the existing draft or replace it with the newly published configuration.

Administration drafts remain in browser `localStorage`; they are not transmitted to a server and are not publication data. QR generation, PDF export, race-ID regeneration and GitHub publishing are not included in Phase 2A.

### Phase 2B race generation

The administration route provides “Schnitzeljagd generieren”, QR previews, “Konfiguration herunterladen”, and “QR-Codes als PDF herunterladen”.

Generation uses `crypto.getRandomValues()` for race IDs and station secrets and `crypto.subtle.digest("SHA-256", ...)` for public station commitments. All identifiers use at least 128 bits of randomness. Every generation creates a new immutable snapshot; JSON and PDF downloads reuse that snapshot instead of regenerating identifiers.

The public JSON contains only the race ID, station metadata, and SHA-256 commitments. Each station QR contains an HTTPS URL with a versioned `v`, `race`, and `station` query payload and the secret in a URL fragment:

```text
https://<deployment>/index.html?v=1&race=<raceId>&station=<stationId>#secret=<secret>
```

Fragments are not sent to the hosting server. Static QR URLs must use the deployment origin and project path; no QR content is transmitted to an external service.

The local PDF has one A4 portrait page per station. It contains the race name, station label and name, a high-contrast QR code, and a German scanning instruction. Downloaded files are not published automatically.

The operator manually replaces `race.config.json` in the repository and distributes the matching printed QR set. Generating or downloading does not publish or change the current race.

Alternative servers may be used, but HTTPS is required to test service-worker behavior outside localhost. A public static server must also serve `race.config.json` with a suitable JSON content type.

### Phase 3 participant experience

The participant entry URL is the START QR generated by Phase 2B. The engine loads `race.config.json`, verifies the QR race ID and station commitment, stores a configuration snapshot in IndexedDB, and restores active sessions after reload or browser restart.

The session model contains `not_started`, `running`, and `completed` states, persisted start/finish timestamps, completed station IDs, chronological scans, section durations, elapsed duration, and optional maximum-duration status. Only successful station scans change progress. Repeated stations and START scans are ignored. FINISH is accepted only after all intermediate stations. While running, the displayed elapsed time updates every second from the persisted start timestamp; a completed race displays its final persisted duration.

The mobile-first participant dashboard has distinct not-started, running, and completed views. START is shown as a start event in the history, not as a required station. The progress counter includes intermediate stations and FINISH only. Station descriptions, completion states, section times, total elapsed times, and the chronological scan history are shown locally. A single top-centered, accessible notification reports successful START, station, and FINISH transitions and disappears after ten seconds; notifications are not replayed when a saved session is restored. The chronological scan history is collapsed by default and can be expanded using its native disclosure control.

Use “QR-Code scannen” to open the integrated camera scanner. Camera permission is requested only after this action, the rear camera is preferred, and all tracks are stopped when the scanner closes. Native `BarcodeDetector` is used when available; the locally bundled `jsQR` decoder is used as a fallback. Camera frames remain in memory and are not stored or transmitted. Camera use generally requires HTTPS or localhost. Existing external-camera URLs are supported, and the app restores a saved session before processing a newly opened QR URL.

When the configured maximum duration is exceeded, a warning is shown and the timer and scanning continue. A completed race shows its race name, final timing, start/finish timestamps, station progress, and full scan history. Privacy and imprint links are in the page footer and remain available offline after the app shell is cached. The administration route remains available directly at `/admin.html` but is not linked from the participant interface.

Completed races can be exported as a locally generated PNG or shared with the browser's native share sheet where file sharing is supported. If sharing is unavailable, the PNG is downloaded instead. Cancelling the native share sheet does not display an error. Exported data is not uploaded.

“Schnitzeljagd zurücksetzen” is available while running and after completion. It requires confirmation and deletes only participant session data from IndexedDB; it does not delete administration drafts or replace `race.config.json`.

The local scanner requires a supported camera API and QR decoder. Actual camera permission prompts, device-specific decoding, and external camera launch behavior must be verified on current Android and iOS devices; automated tests do not substitute for physical-device testing.

## Tests

Run all unit tests:

```powershell
npm test
```

The suite covers configuration and administration behavior, race generation and QR compatibility, participant state transitions and persistence, dashboard view models, station counts, scan history disclosure markup, success-notification gating and timeout/replacement behavior, scanner permissions and cleanup, PNG data generation, and share fallback behavior. Browser camera access itself is not simulated as a physical camera by the Node tests.

## Configuration

`race.config.json` is the public example race. Its JSON shape is documented by `schema/race.config.schema.json`. The example is marked with `isSample: true` and contains no real or usable station secrets.

## Offline and security limitations

The service worker caches the application shell, camera and export modules, locally bundled decoder, and legal pages. It deliberately bypasses cache for `race.config.json`, so an old published configuration should not be returned in place of a newly published race. An active participant continues against the configuration snapshot saved in IndexedDB.

Launching an app or QR URL offline from an external camera application is not guaranteed and requires real Android and iOS testing.

## GitHub Pages deployment

GitHub Pages or an equivalent HTTPS static host can serve this repository. For a published race, the operator replaces `race.config.json`, deploys it, and distributes a matching generated QR set. The application does not publish races automatically.

GitHub Pages may log visitor IP addresses. The legal views must be completed and reviewed before public use.

## Testing and manual verification

Run `npm test` for unit and browser-API mock coverage. For manual camera verification, serve the app at localhost or HTTPS, allow camera access, scan a generated START QR, scan stations including an early FINISH attempt, complete the race, download/share the PNG, cancel the scanner, and reset both a running and completed session. Confirm the preview closes and the camera indicator turns off after cancellation and successful scans.

Real-device testing of normal-camera URL launch, integrated scanner permissions and decoding, share-sheet support, QR print readability, and offline behavior is still required on current Android and iOS versions.

## Contributing

Small reviewable changes are preferred. Keep user-facing text in German and technical documentation in English. Do not add server-side administration or participant upload functionality.

## License

MIT, see [LICENSE](LICENSE). Third-party package information is recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
