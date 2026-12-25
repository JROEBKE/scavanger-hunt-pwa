import test from "node:test";
import assert from "node:assert/strict";

import { sha256Hex } from "../src/crypto-identifiers.js";
import { createQrPayloadUrl, parseQrPayloadUrl } from "../src/qr-payload.js";
import { validateRaceConfig } from "../src/race-config.js";
import {
  processStartQr,
  processStationQr,
  RaceEngineError
} from "../src/race-engine.js";
import {
  calculateElapsed,
  calculateMaximumDurationExceeded,
  createRaceSession,
  validateStoredSession
} from "../src/race-state.js";

async function createTestConfig() {
  const startSecret = "start-secret";
  const stationOneSecret = "station-one-secret";
  const stationTwoSecret = "station-two-secret";
  const finishSecret = "finish-secret";
  const config = {
    schemaVersion: "1.0",
    raceId: "r_test-race",
    name: "Testlauf",
    isSample: false,
    maxDurationMinutes: 30,
    stations: [
      {
        id: "start_test",
        kind: "start",
        number: 0,
        name: "Start",
        description: "Los geht es.",
        secretCommitment: await sha256Hex(startSecret)
      },
      {
        id: "station_one",
        kind: "station",
        number: 1,
        name: "Station 1",
        description: "Erste Station.",
        secretCommitment: await sha256Hex(stationOneSecret)
      },
      {
        id: "station_two",
        kind: "station",
        number: 2,
        name: "Station 2",
        description: "Zweite Station.",
        secretCommitment: await sha256Hex(stationTwoSecret)
      },
      {
        id: "finish_test",
        kind: "finish",
        number: 3,
        name: "Ziel",
        description: "Ankunft.",
        secretCommitment: await sha256Hex(finishSecret)
      }
    ]
  };
  return {
    config,
    secrets: {
      start: startSecret,
      stationOne: stationOneSecret,
      stationTwo: stationTwoSecret,
      finish: finishSecret
    }
  };
}

function payload(applicationUrl, raceId, stationId, secret) {
  return createQrPayloadUrl({
    applicationUrl,
    raceId,
    stationIdentifier: stationId,
    stationSecret: secret
  });
}

test("valid START QR initializes a race session", async () => {
  const fixture = await createTestConfig();
  assert.deepEqual(validateRaceConfig(fixture.config), { valid: true, errors: [] });
  const qr = payload("https://example.org/", fixture.config.raceId, "start_test", fixture.secrets.start);

  const result = await processStartQr({
    payload: qr,
    config: fixture.config,
    timestamp: 1000
  });

  assert.equal(result.changed, true);
  assert.equal(result.session.status, "running");
  assert.equal(result.session.startTimestamp, 1000);
  assert.equal(result.session.raceId, fixture.config.raceId);
});

test("invalid START QR and wrong-race START are rejected", async () => {
  const fixture = await createTestConfig();
  await assert.rejects(
    processStartQr({
      payload: "not-a-url",
      config: fixture.config,
      timestamp: 1000
    }),
    (error) => error instanceof RaceEngineError && error.code === "invalid-start"
  );

  await assert.rejects(
    processStartQr({
      payload: payload("https://example.org/", "r_other", "start_test", fixture.secrets.start),
      config: fixture.config,
      timestamp: 1000
    }),
    (error) => error instanceof RaceEngineError && error.code === "wrong-race"
  );
});

test("invalid START secret is rejected", async () => {
  const fixture = await createTestConfig();
  await assert.rejects(
    processStartQr({
      payload: payload("https://example.org/", fixture.config.raceId, "start_test", "wrong"),
      config: fixture.config,
      timestamp: 1000
    }),
    (error) => error instanceof RaceEngineError && error.code === "invalid-start-secret"
  );
});

test("duplicate START does not restart the session", async () => {
  const fixture = await createTestConfig();
  const qr = payload("https://example.org/", fixture.config.raceId, "start_test", fixture.secrets.start);
  const first = await processStartQr({
    payload: qr,
    config: fixture.config,
    timestamp: 1000
  });
  const repeated = await processStartQr({
    payload: qr,
    config: fixture.config,
    existingSession: first.session,
    timestamp: 5000
  });

  assert.equal(repeated.changed, false);
  assert.equal(repeated.session.startTimestamp, 1000);
  assert.equal(repeated.session.scans.length, 0);
});

test("valid stations are unrestricted and duplicates are ignored", async () => {
  const fixture = await createTestConfig();
  let session = createRaceSession(fixture.config, 1000);

  const stationTwo = await processStationQr({
    payload: payload("https://example.org/", fixture.config.raceId, "station_two", fixture.secrets.stationTwo),
    session,
    timestamp: 3000
  });
  session = stationTwo.session;
  assert.equal(session.completedStations.includes("station_two"), true);

  const stationOne = await processStationQr({
    payload: payload("https://example.org/", fixture.config.raceId, "station_one", fixture.secrets.stationOne),
    session,
    timestamp: 5000
  });
  session = stationOne.session;

  const duplicate = await processStationQr({
    payload: payload("https://example.org/", fixture.config.raceId, "station_one", fixture.secrets.stationOne),
    session,
    timestamp: 6000
  });
  assert.equal(duplicate.changed, false);
  assert.equal(duplicate.session.completedStations.length, 2);
  assert.equal(duplicate.session.scans.length, 2);
});

test("unknown stations and invalid station secrets are rejected", async () => {
  const fixture = await createTestConfig();
  const session = createRaceSession(fixture.config, 1000);

  await assert.rejects(
    processStationQr({
      payload: payload("https://example.org/", fixture.config.raceId, "unknown", "secret"),
      session,
      timestamp: 2000
    }),
    (error) => error instanceof RaceEngineError && error.code === "unknown-station"
  );

  await assert.rejects(
    processStationQr({
      payload: payload("https://example.org/", fixture.config.raceId, "station_one", "wrong"),
      session,
      timestamp: 2000
    }),
    (error) => error instanceof RaceEngineError && error.code === "invalid-secret"
  );
});

test("early FINISH is rejected and successful FINISH completes the race", async () => {
  const fixture = await createTestConfig();
  let session = createRaceSession(fixture.config, 1000);
  const finishPayload = payload("https://example.org/", fixture.config.raceId, "finish_test", fixture.secrets.finish);

  await assert.rejects(
    processStationQr({
      payload: finishPayload,
      session,
      timestamp: 2000
    }),
    (error) => error instanceof RaceEngineError && error.code === "finish-before-stations"
  );

  for (const [stationId, secret, timestamp] of [
    ["station_two", fixture.secrets.stationTwo, 3000],
    ["station_one", fixture.secrets.stationOne, 5000]
  ]) {
    const result = await processStationQr({
      payload: payload("https://example.org/", fixture.config.raceId, stationId, secret),
      session,
      timestamp
    });
    session = result.session;
  }

  const finish = await processStationQr({
    payload: finishPayload,
    session,
    timestamp: 7000
  });
  assert.equal(finish.session.status, "completed");
  assert.equal(finish.session.finishTimestamp, 7000);
  assert.equal(finish.session.totalElapsedMs, 6000);
  assert.equal(finish.session.sections.length, 3);

  await assert.rejects(
    processStationQr({
      payload: payload("https://example.org/", fixture.config.raceId, "station_one", fixture.secrets.stationOne),
      session: finish.session,
      timestamp: 8000
    }),
    (error) => error instanceof RaceEngineError && error.code === "completed"
  );
});

test("elapsed, section, and maximum duration calculations are deterministic", () => {
  const session = {
    raceId: "r_test",
    configuration: { maxDurationMinutes: 30 },
    startTimestamp: 1000,
    finishTimestamp: null,
    status: "running"
  };

  assert.equal(calculateElapsed(1000, 61000), 60000);
  assert.equal(calculateMaximumDurationExceeded(session, 1000 + 30 * 60 * 1000 + 1), true);
  assert.equal(calculateMaximumDurationExceeded(session, 1000 + 30 * 60 * 1000), false);
});

test("stored session validation preserves configuration snapshot", () => {
  const session = createRaceSession({
    raceId: "r_snapshot",
    name: "Snapshot",
    maxDurationMinutes: null,
    stations: []
  }, 1000);
  assert.equal(validateStoredSession(session), true);

  session.status = "unknown";
  assert.equal(validateStoredSession(session), false);
});

test("QR payload parser rejects malformed payloads", () => {
  assert.equal(parseQrPayloadUrl("https://example.org/index.html"), null);
  assert.equal(parseQrPayloadUrl("https://example.org/index.html?v=1&race=x"), null);
});
