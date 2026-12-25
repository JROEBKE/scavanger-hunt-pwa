# Third-Party Notices

## Project tooling

The project uses Node.js built-in modules for the test runner and local static server:

- Node.js test runner: `node:test`
- Node.js file and HTTP modules

Node.js is external to the repository and must be licensed and distributed according to its own upstream terms.

## Browser runtime dependencies

- `vendor/qrcode.mjs`: QR Code Generator for JavaScript by Kazuhiko Arase.
  - Version: vendored implementation used by this project
  - License: MIT
  - Copyright: (c) 2009 Kazuhiko Arase
  - Vendored locally; no CDN or external runtime request.
- `vendor/jsQR.js`: jsQR QR-code decoder.
  - Version: 1.4.0
  - License: Apache License 2.0
  - License text: [vendor/JSQR-LICENSE.txt](vendor/JSQR-LICENSE.txt)
  - Used as a local fallback when the native `BarcodeDetector` API is unavailable.
  - Vendored locally; no CDN or external runtime request.
