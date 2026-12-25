# Agent instructions

Read `docs/REQUIREMENTS.md` and `docs/IMPLEMENTATION_PLAN.md` before modifying code. Implement only the assigned phase. Do not silently change requirements.

- Use vanilla JavaScript, HTML, CSS, browser-native APIs; minimize dependencies and prefer MIT-licensed packages. Document all licenses.
- User-facing text, errors, PDFs and PNGs: German. README, technical docs, code identifiers, comments and tests: English. Centralize German UI strings.
- No backend, database, login, tracking, analytics, geolocation, or transmission of participant progress. Race configuration is a static JSON file hosted with the app. Progress stays in IndexedDB.
- Participant entry is a START QR URL. Validate race IDs, station secrets and hashes. The START QR is distinct from intermediate and FINISH QRs. Never put raw station secrets in publicly hosted race.config.json. Do not assume static hashes prevent sharing or intentional client-side tampering.
- All new admin-generated race IDs and secrets must use Web Crypto secure randomness. Editing/publishing a race creates new IDs and new QR codes.
- Service worker must cache app shell and privacy/imprint pages, preserve an active local race snapshot, and not serve stale published config for a new race. Offline launch from external camera app is not guaranteed and requires real-device testing.
- Noindex on every HTML route, appropriate robots.txt, no sitemap. This is not access control.
- Add unit tests and functional tests for every implemented workflow. Never claim physical device tests without running them. Keep tests repeatable and provide commands in README.
- Accessible UI with WCAG 2.2 AA as target. Mobile participant experience, desktop-first admin experience.
- Work in small reviewable changes. Report assumptions, tests executed, failures, and remaining risks.
