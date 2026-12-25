import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { resolvePublicFilePath } from "../scripts/serve.js";

test("all HTML views link to privacy and imprint and disallow indexing", async () => {
  const htmlFiles = ["index.html", "admin.html", "privacy.html", "imprint.html"];

  for (const fileName of htmlFiles) {
    const html = await readFile(new URL(`../${fileName}`, import.meta.url), "utf8");
    assert.match(html, /href="\.\/privacy\.html"/);
    assert.match(html, /href="\.\/imprint\.html"/);
    assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  }

  const robots = await readFile(new URL("../robots.txt", import.meta.url), "utf8");
  assert.match(robots, /Disallow:\s*\/?/);
  assert.equal(await stat(new URL("../sitemap.xml", import.meta.url)).then(
    () => true,
    () => false
  ), false);
});

test("administration exposes explicit draft controls and conflict actions", async () => {
  const html = await readFile(
    new URL("../admin.html", import.meta.url),
    "utf8"
  );

  assert.match(html, />Entwurf speichern</);
  assert.match(html, />Entwurf laden</);
  assert.match(html, />Änderungen verwerfen</);
  assert.match(html, /id="race-name"/);
  assert.match(html, /id="configuration-conflict"/);
  assert.match(html, /Neu veröffentlichte Konfiguration laden/);
});

test("administration exposes Phase 2B generation and downloads", async () => {
  const html = await readFile(
    new URL("../admin.html", import.meta.url),
    "utf8"
  );
  assert.match(html, />Schnitzeljagd generieren</);
  assert.match(html, />Konfiguration herunterladen</);
  assert.match(html, />QR-Codes als PDF herunterladen</);
  assert.match(html, /Noch keine Schnitzeljagd generiert/);
});

test("participant page exposes race controls and accessible notification region", async () => {
  const html = await readFile(
    new URL("../index.html", import.meta.url),
    "utf8"
  );
  assert.match(html, /id="participant-race-id"/);
  assert.match(html, /id="notification"[^>]*role="status"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /id="completed-count"/);
  assert.match(html, /id="elapsed-duration"/);
  assert.match(html, /id="reset-running"/);
  assert.match(html, /id="reset-completed"/);
  assert.match(html, /id="scanner-dialog"/);
  assert.match(html, /id="reset-dialog"/);
  assert.match(html, /id="scan-start"/);
  assert.match(html, /id="scan-running"/);
  assert.match(html, /id="station-overview"/);
  assert.match(html, /id="scan-history"/);
  assert.match(html, /id="download-result"/);
  assert.match(html, /id="share-result"/);
  assert.match(html, /id="update-notice"[^>]*role="status"/);
  assert.match(html, /id="reset-corrupt-session"/);
  assert.doesNotMatch(html, /href="\.\/admin\.html"/);
});

test("participant rendering avoids HTML parsing for untrusted race text", async () => {
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(app, /element\.textContent\s*=\s*text/);
  assert.doesNotMatch(app, /\.innerHTML\s*=/);
  assert.doesNotMatch(app, /\.insertAdjacentHTML\s*\(/);
});

test("race name is a visible editable text input in administration UI", async () => {
  const html = await readFile(
    new URL("../admin.html", import.meta.url),
    "utf8"
  );
  assert.match(
    html,
    /<input id="race-name" name="raceName" type="text" required>/
  );
  assert.doesNotMatch(html, /<(?:dd|span)[^>]*id="race-name"/);
});

test("service worker cache is versioned and waits for an explicit update", async () => {
  const serviceWorker = await readFile(
    new URL("../sw.js", import.meta.url),
    "utf8"
  );
  assert.match(serviceWorker, /schnitzeljagd-shell-v11/);
  assert.match(serviceWorker, /src\/participant-view\.js/);
  assert.match(serviceWorker, /src\/camera-scanner\.js/);
  assert.match(serviceWorker, /src\/status-notification\.js/);
  assert.match(serviceWorker, /src\/participant-notifications\.js/);
  assert.match(serviceWorker, /src\/result-export\.js/);
  assert.match(serviceWorker, /vendor\/jsQR\.js/);
  assert.match(serviceWorker, /ACTIVATE_UPDATE/);
  assert.match(serviceWorker, /event\.waitUntil\(self\.skipWaiting\(\)\)/);
  assert.doesNotMatch(
    serviceWorker.slice(serviceWorker.indexOf('addEventListener("install"'), serviceWorker.indexOf('addEventListener("message"')),
    /skipWaiting/
  );
  assert.match(serviceWorker, /clients\.claim/);
  assert.match(serviceWorker, /ignoreSearch:\s*true/);
  assert.match(serviceWorker, /race\.config\.json/);
  assert.match(serviceWorker, /startsWith\(CACHE_PREFIX\)/);
});

test("the service worker pre-caches every local runtime module", async () => {
  const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const runtimeFiles = new Set();
  const entryFiles = ["index.html", "admin.html"];
  for (const entry of entryFiles) {
    const html = await readFile(resolve(projectRoot, entry), "utf8");
    for (const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
      if (match[1].startsWith("./") && /\.(?:m?js)$/.test(match[1])) {
        runtimeFiles.add(resolve(projectRoot, match[1].slice(2)));
      }
    }
  }

  const pending = [...runtimeFiles];
  while (pending.length > 0) {
    const file = pending.pop();
    const source = await readFile(file, "utf8");
    const imports = [
      ...source.matchAll(/\bfrom\s*["']([^"']+)["']/g),
      ...source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)
    ];
    for (const match of imports) {
      if (!match[1].startsWith(".")) {
        continue;
      }
      const importedFile = resolve(dirname(file), match[1]);
      await stat(importedFile);
      if (!runtimeFiles.has(importedFile)) {
        runtimeFiles.add(importedFile);
        pending.push(importedFile);
      }
    }
  }

  const serviceWorker = await readFile(resolve(projectRoot, "sw.js"), "utf8");
  for (const file of runtimeFiles) {
    const urlPath = relative(projectRoot, file).split(sep).join("/");
    assert.ok(
      serviceWorker.includes(`"./${urlPath}"`),
      `Service worker must pre-cache ${urlPath}`
    );
  }
});

test("manifest declares standard and maskable icons", async () => {
  const manifest = JSON.parse(await readFile(
    new URL("../manifest.webmanifest", import.meta.url),
    "utf8"
  ));
  const sources = manifest.icons.map((icon) => icon.src);

  assert.deepEqual(sources, [
    "./icons/icon-192.png",
    "./icons/icon-512.png",
    "./icons/icon-maskable-192.png",
    "./icons/icon-maskable-512.png"
  ]);
  assert.ok(manifest.icons.some((icon) =>
    icon.purpose === "any" && icon.sizes === "192x192"
  ));
  assert.ok(manifest.icons.some((icon) =>
    icon.purpose === "maskable" && icon.sizes === "512x512"
  ));

  for (const icon of manifest.icons) {
    await stat(new URL(`../${icon.src.replace("./", "")}`, import.meta.url));
  }
});

test("public server path rejects traversal and sibling-prefix paths", () => {
  const root = resolve("C:\\workspace\\scavenger");

  assert.equal(resolvePublicFilePath(root, "/../secret.txt"), null);
  assert.equal(resolvePublicFilePath(root, "/..\\secret.txt"), null);
  assert.equal(
    resolvePublicFilePath(root, "/..\\..\\scavenger-other\\secret.txt"),
    null
  );
  assert.equal(
    resolvePublicFilePath(root, "/privacy.html"),
    resolve(root, "privacy.html")
  );
});
