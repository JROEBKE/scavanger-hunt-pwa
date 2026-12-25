# Phase 4 Release Readiness Checklist

Status definitions:

- **Passed**: verified by an executed automated check or documented evidence.
- **Failed**: a known release requirement is unmet.
- **Not tested**: no sufficient evidence has been collected.

Manual-device items must include device, OS, browser version, and test date before release.

## Application and functional behavior

| Check | Status | Evidence / remaining action |
| --- | --- | --- |
| Static hosting; no backend, database server, or participant upload | Passed | Runtime code uses same-origin static fetches and browser storage only. |
| GitHub Pages project-path URLs | Passed | Manifest and worker resources use application-relative paths; generated QR URL path is tested. |
| Initial online participant shell and legal routes | Passed | Local browser loaded the participant route and both legal views; deployment remains untested. |
| First-ever launch while offline is not claimed | Passed | Documented as unsupported; no race configuration is cached. |
| Offline reopening after installation | Passed | Local browser reopened the cached participant shell and both legal pages with network disabled; installed-device behavior remains untested. |
| Offline active-race restoration, scan validation, timer, and finish | Passed | Local browser restored an IndexedDB session, scanned an intermediate station and FINISH, and displayed the final count while network requests failed; deterministic unit coverage also passes. |
| Offline reset and result PNG export | Not tested | Unit coverage exists for storage reset and PNG generation; exercise through browser offline mode. |
| New START without an available published config is rejected | Passed | Browser test confirmed a fresh offline START shows a German unavailable-configuration message and creates no session; config is network-only. |
| Wrong-race QR cannot mix with the saved race snapshot | Passed | Race engine and race-ID mismatch unit tests pass. |
| Corrupt session is retained until explicit confirmed deletion | Passed | Validator and persistence regression tests pass. |
| Missing database, failed read, interrupted/quota write, completion, and reset | Passed | IndexedDB API mock tests pass; browser-specific quota behavior remains untested. |
| Duplicate station scans and finish gate | Passed | Race engine regression tests pass. |
| Clean first visit registers and installs the service worker | Passed | Browser test confirmed automatic registration and complete v11 shell precache. |
| Browser restart and update during an active race | Not tested | Verify in a persistent browser profile; IndexedDB restoration is covered by unit tests. |
| Administration drafts survive worker update | Not tested | Verify using an explicitly saved localStorage draft during an actual worker update. |
| Camera permission denial and scanner cleanup | Passed | Browser API mock tests pass. Real permission prompts and camera release remain device checks. |
| Privacy/imprint navigation, noindex metadata, robots, and no sitemap | Passed | Unit tests inspect all HTML routes, links, robots.txt, and absent sitemap. |
| Administration draft conflict behavior | Passed | Existing draft and published-baseline tests pass. |

## Automated quality

| Check | Status | Evidence / remaining action |
| --- | --- | --- |
| Complete unit suite | Passed | 85 tests passed; run `npm test` after future code changes. |
| JavaScript syntax | Passed | 32 project JavaScript files checked with `node --check`; repeat after final edits. |
| Service worker runtime-module precache coverage | Passed | Test walks participant/admin static and dynamic import graphs against the worker cache list. |
| Controlled update lifecycle | Passed | Unit tests verify no first-install reload, explicit update message, and one reload after controller change. |
| Actual browser service-worker offline behavior | Passed | Local browser verified cached shell/legal navigation and offline session continuation. |
| Actual browser update acceptance | Passed | A changed worker waited for user action; accepting the update activated v11, reloaded the participant route, and removed the old app cache. Admin-route update acceptance remains untested. |
| `git diff --check` | Passed | `git -c core.whitespace=cr-at-eol diff --check` completed without errors. |
| WCAG 2.2 AA manual audit | Not tested | Check keyboard/screen-reader operation, contrast, zoom/reflow, and touch targets. |
| Physical Android test | Not tested | Test normal-camera URL launch, integrated scanning, offline continuation, and camera cleanup. |
| Physical iOS test | Not tested | Test normal-camera URL launch, integrated scanning, offline continuation, share behavior, and camera cleanup. |
| QR print readability | Not tested | Print the generated PDF and test every QR at intended print size and lighting. |

## Security, privacy, and licensing

| Check | Status | Evidence / remaining action |
| --- | --- | --- |
| QR URL scheme, path, parameter cardinality, and size validation | Passed | Unit tests reject insecure, off-route, duplicate, extra, and oversized payloads. |
| Station secrets absent from public config and not logged by app | Passed | Generated-config and source inspection; QR secrets are placed in URL fragments. |
| Untrusted station text rendered without HTML parsing | Passed | DOM construction uses `textContent`; source regression test checks for unsafe insertion APIs. |
| No analytics, tracking cookies, geolocation, CDN, or progress upload | Passed | Static source review; hosting-provider access logs remain outside app control. |
| Local storage tampering, clock changes, and QR sharing | Passed | Accepted product limitations documented; no anti-cheat guarantee is made. |
| MIT project license | Passed | `LICENSE` is present. |
| jsQR license and version | Passed | Local jsQR 1.4.0 with Apache-2.0 notice/license file. |
| QR Code Generator exact upstream version | Failed | The vendored source has no version marker and its import commit has no upstream tag. Verify provenance/version before public redistribution. |
| Operator-specific privacy and imprint content | Failed | Pages are placeholders; complete and legally review them before publication. |
| GitHub Pages deployment and noindex verification by crawler | Not tested | Deploy a test build, inspect project-subpath behavior and response headers/HTML; noindex is not access control. |

## Release blockers

1. Complete operator-specific Datenschutz and Impressum content and review.
2. Verify and record the exact upstream version/provenance of `vendor/qrcode.mjs`.
3. Complete offline reset/PNG export checks and manual Android/iOS, accessibility, and printed-QR checks.
4. Verify the deployed GitHub Pages project path and noindex behavior before distributing START QR codes.
