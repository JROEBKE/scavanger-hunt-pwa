import test from "node:test";
import assert from "node:assert/strict";

import {
  generateRandomToken,
  sha256Hex
} from "../src/crypto-identifiers.js";
import {
  createQrPayloadUrl,
  getApplicationBaseUrl,
  parseQrPayloadUrl
} from "../src/qr-payload.js";
import {
  generateRaceSnapshot,
  isSnapshotOutdated
} from "../src/race-generation.js";
import { createDraftFingerprint, validateAdministrationDraft } from "../src/admin-config.js";
import { validateRaceConfig } from "../src/race-config.js";
import { createQrMatrix } from "../src/qr-renderer.js";
import { createQrPdf } from "../src/pdf-export.js";
import { createRaceConfigJson } from "../src/config-download.js";

function createDraft(intermediateCount = 2) {
  const stations = [
    {
      id: "draft-start",
      kind: "start",
      name: "Start",
      description: "Los geht es.",
      secretCommitment: ""
    }
  ];
  for (let index = 1; index <= intermediateCount; index += 1) {
    stations.push({
      id: `draft-station-${index}`,
      kind: "station",
      name: `Station ${index}`,
      description: `Beschreibung ${index}`,
      secretCommitment: ""
    });
  }
  stations.push({
    id: "draft-finish",
    kind: "finish",
    name: "Ziel",
    description: "Ankunft.",
    secretCommitment: ""
  });
  return {
    schemaVersion: "1.0",
    raceId: "published-race-id",
    name: "Test-Schnitzeljagd",
    isSample: true,
    maxDurationMinutes: 90,
    stations
  };
}

test("secure race ID and station secrets use at least 128 random bits", () => {
  const raceIdPart = generateRandomToken(16);
  const secret = generateRandomToken(16);

  assert.ok(raceIdPart.length >= 22);
  assert.ok(secret.length >= 22);
  assert.notEqual(raceIdPart, generateRandomToken(16));
  assert.notEqual(secret, generateRandomToken(16));
});

test("SHA-256 commitment matches a station secret", async () => {
  const secret = "ein-sicheres-zufallsgeheimnis";
  const commitment = await sha256Hex(secret);
  assert.match(commitment, /^[a-f0-9]{64}$/);
  assert.equal(
    await sha256Hex(secret),
    commitment
  );
});

test("generated race is valid, immutable, and has no raw public secrets", async () => {
  const draft = createDraft(20);
  assert.deepEqual(validateAdministrationDraft(draft), []);
  const snapshot = await generateRaceSnapshot({
    draft,
    applicationUrl: "https://example.org/scavanger-hunt-pwa/"
  });

  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(snapshot.config.stations.length, 22);
  assert.deepEqual(validateRaceConfig(snapshot.config), { valid: true, errors: [] });
  assert.equal(snapshot.config.isSample, false);
  assert.equal(new Set(snapshot.secrets.map((item) => item.stationSecret)).size, 22);
  assert.equal(new Set(snapshot.config.stations.map((item) => item.id)).size, 22);

  const json = createRaceConfigJson(snapshot.config);
  assert.equal(json.includes('"secret":'), false);
  assert.equal(json.includes('"stationSecret":'), false);
});

test("new generations produce completely new race IDs and secrets", async () => {
  const draft = createDraft(2);
  const first = await generateRaceSnapshot({
    draft,
    applicationUrl: "https://example.org/scavanger-hunt-pwa/"
  });
  const second = await generateRaceSnapshot({
    draft,
    applicationUrl: "https://example.org/scavanger-hunt-pwa/"
  });

  assert.notEqual(first.config.raceId, second.config.raceId);
  assert.notDeepEqual(first.secrets, second.secrets);
});

test("START, intermediate, and FINISH payloads identify the race and station", async () => {
  const snapshot = await generateRaceSnapshot({
    draft: createDraft(2),
    applicationUrl: "https://example.org/scavanger-hunt-pwa/"
  });
  const [start, intermediate, finish] = [
    snapshot.qrArtifacts[0],
    snapshot.qrArtifacts[1],
    snapshot.qrArtifacts.at(-1)
  ];

  assert.equal(parseQrPayloadUrl(start.payload).raceId, snapshot.config.raceId);
  assert.equal(parseQrPayloadUrl(start.payload).stationIdentifier, start.station.id);
  assert.equal(parseQrPayloadUrl(intermediate.payload).stationIdentifier, intermediate.station.id);
  assert.equal(parseQrPayloadUrl(finish.payload).stationIdentifier, finish.station.id);
  assert.equal(start.station.kind, "start");
  assert.equal(intermediate.station.kind, "station");
  assert.equal(finish.station.kind, "finish");

  const url = new URL(start.payload);
  assert.equal(url.protocol, "https:");
  assert.equal(url.pathname, "/scavanger-hunt-pwa/index.html");
  assert.equal(url.searchParams.get("race"), snapshot.config.raceId);
});

test("QR payload URL encoding and decoding round trips", () => {
  const payload = createQrPayloadUrl({
    applicationUrl: "https://example.org/scavanger-hunt-pwa/",
    raceId: "r_test-race",
    stationIdentifier: "station_test",
    stationSecret: "secret+/="
  });
  assert.deepEqual(parseQrPayloadUrl(payload), {
    version: 1,
    raceId: "r_test-race",
    stationIdentifier: "station_test",
    secret: "secret+/="
  });
});

test("QR payload parser rejects insecure, off-route, ambiguous, and oversized URLs", () => {
  const valid = "https://example.org/hunt/index.html?v=1&race=r_test-race&station=station_1#secret=secret";
  assert.equal(parseQrPayloadUrl(valid)?.stationIdentifier, "station_1");
  assert.equal(
    parseQrPayloadUrl(valid.replace("https://", "http://")),
    null
  );
  assert.equal(
    parseQrPayloadUrl(valid.replace("/hunt/index.html", "/other.html")),
    null
  );
  assert.equal(
    parseQrPayloadUrl(valid.replace("&race=r_test-race", "&race=r_test-race&race=r_test-race")),
    null
  );
  assert.equal(parseQrPayloadUrl(`${valid}&extra=value`), null);
  assert.equal(parseQrPayloadUrl(`${valid}x`.padEnd(2049, "x")), null);
});

test("deployment base URL rejects insecure non-local hosts", () => {
  assert.throws(
    () => getApplicationBaseUrl("http://example.org/project/admin.html"),
    /HTTPS oder localhost/
  );
  assert.equal(
    getApplicationBaseUrl("https://example.org/project/admin.html"),
    "https://example.org/project/"
  );
});

test("QR preview matrix is generated for every payload", async () => {
  const snapshot = await generateRaceSnapshot({
    draft: createDraft(2),
    applicationUrl: "https://example.org/"
  });
  for (const artifact of snapshot.qrArtifacts) {
    const matrix = createQrMatrix(artifact.payload);
    assert.ok(matrix.length >= 21);
    assert.equal(matrix.length, matrix[0].length);
  }
});

test("PDF contains one A4 page per generated station", async () => {
  const snapshot = await generateRaceSnapshot({
    draft: createDraft(20),
    applicationUrl: "https://example.org/"
  });
  const blob = createQrPdf(snapshot);
  const pdf = await blob.text();

  assert.equal(blob.type, "application/pdf");
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\/MediaBox \[0 0 595 842\]/);
  assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 22);
  assert.match(pdf, /START/);
  assert.match(pdf, /FINISH/);
});

test("generated artifacts become outdated after draft changes", async () => {
  const draft = createDraft(2);
  const snapshot = await generateRaceSnapshot({
    draft,
    applicationUrl: "https://example.org/"
  });

  assert.equal(isSnapshotOutdated(snapshot, draft), false);
  const changed = JSON.parse(JSON.stringify(draft));
  changed.name = "Geänderte Schnitzeljagd";
  assert.equal(isSnapshotOutdated(snapshot, changed), true);
});

test("artifact snapshot source fingerprint is stable", () => {
  const draft = createDraft(2);
  const fingerprint = createDraftFingerprint(draft);
  const copy = JSON.parse(JSON.stringify(draft));
  assert.equal(createDraftFingerprint(copy), fingerprint);
  copy.stations[1].description = "Geändert";
  assert.notEqual(createDraftFingerprint(copy), fingerprint);
});
