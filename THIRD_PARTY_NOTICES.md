# Dependency Audit

No third-party runtime or development packages are required for Phase 1.

The project uses Node.js built-in modules for the test runner and local static server:

- Node.js test runner: `node:test`
- Node.js file and HTTP modules

Node.js is external to the repository and must be licensed and distributed according to its own upstream terms. There are currently no third-party browser runtime dependencies.

## Phase 2B browser dependencies

- `vendor/qrcode.mjs`: QR Code Generator for JavaScript by Kazuhiko Arase.
  - License: MIT
  - Copyright: (c) 2009 Kazuhiko Arase
  - License text: https://opensource.org/licenses/mit-license.php
  - Vendored locally; no CDN or external runtime request.
