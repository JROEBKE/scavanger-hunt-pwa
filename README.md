# Schnitzeljagd PWA

**Status: Phase 2B administration and race production. Participant flow is not implemented yet.**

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

## Architecture

The application uses static HTML, CSS, and vanilla JavaScript. Browser-native APIs are preferred. Future participant progress will remain in IndexedDB and will not be sent to a server. The race is defined by a static `race.config.json`; public station entries contain SHA-256 commitments, not raw station secrets.

## Requirements

- A modern browser
- Node.js 18 or newer for tests and the optional local server

No third-party runtime dependency is required for the application shell. Phase 2B vendors MIT-licensed `qrcode-generator` locally in `vendor/`; it is not loaded from a CDN.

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

## Tests

Run all unit tests:

```powershell
npm test
```

The tests cover example config validity, schema version handling, duplicate IDs, forbidden raw secrets, and race-ID mismatch.

## Configuration

`race.config.json` is the public example race. Its JSON shape is documented by `schema/race.config.schema.json`. The example is marked with `isSample: true` and contains no real or usable station secrets.

## Offline and security limitations

The service worker caches the application shell and legal pages. It deliberately bypasses cache for `race.config.json`, so an old published configuration should not be returned in place of a newly published race. IndexedDB snapshots and active-race conflict behavior are not implemented until later phases.

Launching an app or QR URL offline from an external camera application is not guaranteed and requires real Android and iOS testing.

## GitHub Pages deployment

GitHub Pages or an equivalent HTTPS static host can serve this repository. For a future published race, the operator replaces `race.config.json`, deploys it, and distributes a matching generated QR set. The Phase 1 shell does not publish or generate races.

GitHub Pages may log visitor IP addresses. The legal views must be completed and reviewed before public use.

## Testing and manual verification

Automated browser tests are outside Phase 1 scope. Real-device normal-camera launch, integrated camera permissions, QR print readability, and offline behavior must be tested manually in later phases.

## Contributing

Small reviewable changes are preferred. Keep user-facing text in German and technical documentation in English. Do not add server-side administration or participant upload functionality.

## License

MIT, see [LICENSE](LICENSE). Third-party package information is recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
