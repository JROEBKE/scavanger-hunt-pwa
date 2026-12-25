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
  getStationProgress,
  validateStoredSession
} from "../src/race-state.js";
import { generateRaceSnapshot } from "../src/race-generation.js";
import {
  createElapsedTicker,
  syncElapsedTicker
} from "../src/elapsed-ticker.js";
import {
  loadParticipantSession,
  resetParticipantSession,
  saveParticipantSession
} from "../src/participant-store.js";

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

function createFakeIndexedDb({ failWrites = false, failReads = false } = {}) {
  const values = new Map();
  const objectStoreNames = new Set();
  const indexedDBApi = {
    open() {
      const request = {};
      queueMicrotask(() => {
        const database = {
          objectStoreNames: {
            contains: (name) => objectStoreNames.has(name)
          },
          close() {},
          createObjectStore(name) {
            objectStoreNames.add(name);
          },
          transaction() {
            const transaction = {};
            transaction.objectStore = () => ({
              get(key) {
                const getRequest = {};
                queueMicrotask(() => {
                  if (failReads) {
                    getRequest.error = new Error("read failed");
                    getRequest.onerror?.();
                    transaction.error = getRequest.error;
                    transaction.onabort?.();
                    return;
                  }
                  getRequest.result = values.get(key);
                  getRequest.onsuccess?.();
                  queueMicrotask(() => transaction.oncomplete?.());
                });
                return getRequest;
              },
              put(value, key) {
                if (failWrites) {
                  transaction.error = new Error("quota exceeded");
                  transaction.error.name = "QuotaExceededError";
                  queueMicrotask(() => transaction.onabort?.());
                  return;
                }
                values.set(key, structuredClone(value));
                queueMicrotask(() => transaction.oncomplete?.());
              },
              delete(key) {
                values.delete(key);
                queueMicrotask(() => transaction.oncomplete?.());
              }
            });
            return transaction;
          }
        };
        request.result = database;
        request.onsuccess?.();
      });
      return request;
    }
  };
  return indexedDBApi;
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
      payload: payload("https://example.org/", "r_other-race", "start_test", fixture.secrets.start),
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

test("stored session validation preserves configuration snapshot", async () => {
  const { config } = await createTestConfig();
  const session = createRaceSession(config, 1000);
  assert.equal(validateStoredSession(session), true);

  session.status = "unknown";
  assert.equal(validateStoredSession(session), false);
});

test("QR payload parser rejects malformed payloads", () => {
  assert.equal(parseQrPayloadUrl("https://example.org/index.html"), null);
  assert.equal(parseQrPayloadUrl("https://example.org/index.html?v=1&race=x"), null);
});

test("START is excluded from total and completed station counts", async () => {
  const fixture = await createTestConfig();
  const started = await processStartQr({
    payload: payload(
      "https://example.org/",
      fixture.config.raceId,
      "start_test",
      fixture.secrets.start
    ),
    config: fixture.config,
    timestamp: 1000
  });

  assert.deepEqual(getStationProgress(
    started.session.configuration,
    started.session.completedStations
  ), { completed: 0, total: 3 });
  assert.equal(started.session.completedStations.includes("start_test"), false);

  const repeatedStart = await processStationQr({
    payload: payload(
      "https://example.org/",
      fixture.config.raceId,
      "start_test",
      fixture.secrets.start
    ),
    session: started.session,
    timestamp: 2000
  });
  assert.equal(repeatedStart.changed, false);
  assert.deepEqual(getStationProgress(
    repeatedStart.session.configuration,
    repeatedStart.session.completedStations
  ), { completed: 0, total: 3 });
});

test("intermediate stations and FINISH count as completed stations", async () => {
  const fixture = await createTestConfig();
  let session = createRaceSession(fixture.config, 1000);
  const progress = () =>
    getStationProgress(session.configuration, session.completedStations);

  for (const [stationId, secret, timestamp, expectedCompleted] of [
    ["station_one", fixture.secrets.stationOne, 2000, 1],
    ["station_two", fixture.secrets.stationTwo, 3000, 2],
    ["finish_test", fixture.secrets.finish, 4000, 3]
  ]) {
    const result = await processStationQr({
      payload: payload(
        "https://example.org/",
        fixture.config.raceId,
        stationId,
        secret
      ),
      session,
      timestamp
    });
    session = result.session;
    assert.deepEqual(progress(), { completed: expectedCompleted, total: 3 });
  }
  assert.equal(session.status, "completed");
});

test("elapsed ticker updates from persisted start time without scans", () => {
  let now = 1000;
  let intervalCallback;
  let intervalCount = 0;
  const cleared = [];
  const elapsedValues = [];
  const ticker = createElapsedTicker({
    now: () => now,
    onTick: (elapsed) => elapsedValues.push(elapsed),
    setIntervalImpl(callback, intervalMs) {
      assert.equal(intervalMs, 1000);
      intervalCount += 1;
      intervalCallback = callback;
      return intervalCount;
    },
    clearIntervalImpl(handle) {
      cleared.push(handle);
    }
  });

  const restoredPersistedStartTime = 500;
  assert.equal(ticker.start(restoredPersistedStartTime), true);
  assert.equal(ticker.start(restoredPersistedStartTime), false);
  now = 2500;
  intervalCallback();

  assert.deepEqual(elapsedValues, [500, 2000]);
  assert.equal(intervalCount, 1);
  ticker.stop();
  assert.deepEqual(cleared, [1]);
});

test("elapsed ticker stops when race is completed", () => {
  let callback;
  let cleared = 0;
  const elapsed = [];
  const ticker = createElapsedTicker({
    now: () => 3000,
    onTick: (value) => elapsed.push(value),
    setIntervalImpl(value) {
      callback = value;
      return 4;
    },
    clearIntervalImpl() {
      cleared += 1;
    }
  });
  const runningSession = { status: "running", startTimestamp: 1000 };
  syncElapsedTicker(ticker, runningSession);
  assert.equal(ticker.running, true);

  syncElapsedTicker(ticker, {
    ...runningSession,
    status: "completed",
    finishTimestamp: 3000,
    totalElapsedMs: 2000
  });
  assert.equal(ticker.running, false);
  assert.equal(cleared, 1);
  const priorUpdates = elapsed.length;
  callback();
  assert.equal(elapsed.length, priorUpdates);
});

test("Phase 2B generated START and station QR codes complete only after all stations", async () => {
  const sourceDraft = {
    name: "Generated compatibility race",
    maxDurationMinutes: null,
    stations: [
      { kind: "start", name: "Start", description: "" },
      { kind: "station", name: "Station 1", description: "" },
      { kind: "station", name: "Station 2", description: "" },
      { kind: "finish", name: "Ziel", description: "" }
    ]
  };
  const snapshot = await generateRaceSnapshot({
    draft: sourceDraft,
    applicationUrl: "https://example.org/scavanger-hunt-pwa/"
  });
  const start = snapshot.qrArtifacts.find((artifact) => artifact.station.kind === "start");
  const intermediate = snapshot.qrArtifacts.filter((artifact) => artifact.station.kind === "station");
  const finish = snapshot.qrArtifacts.find((artifact) => artifact.station.kind === "finish");

  let result = await processStartQr({
    payload: start.payload,
    config: snapshot.config,
    timestamp: 1000
  });
  let session = result.session;

  await assert.rejects(
    processStationQr({
      payload: finish.payload,
      session,
      timestamp: 2000
    }),
    (error) => error instanceof RaceEngineError && error.code === "finish-before-stations"
  );
  assert.equal(session.status, "running");
  assert.equal(session.completedStations.includes(finish.station.id), false);

  for (const [index, artifact] of intermediate.entries()) {
    result = await processStationQr({
      payload: artifact.payload,
      session,
      timestamp: 3000 + index * 1000
    });
    session = result.session;
  }
  result = await processStationQr({
    payload: finish.payload,
    session,
    timestamp: 5000
  });
  session = result.session;

  assert.equal(session.status, "completed");
  assert.equal(
    session.completedStations.length,
    intermediate.length + 1
  );
  assert.equal(
    intermediate.every((artifact) =>
      session.completedStations.includes(artifact.station.id)
    ),
    true
  );
  assert.equal(session.completedStations.includes(start.station.id), false);
  assert.equal(session.completedStations.includes(finish.station.id), true);
  assert.equal(session.scans.at(-1).stationId, finish.station.id);
  assert.equal(session.totalElapsedMs, 4000);
  await assert.rejects(
    processStationQr({
      payload: intermediate[0].payload,
      session,
      timestamp: 6000
    }),
    (error) => error instanceof RaceEngineError && error.code === "completed"
  );
});

test("completed state persists and survives session restoration in IndexedDB", async () => {
  const indexedDBApi = createFakeIndexedDb();
  const fixture = await createTestConfig();
  let session = createRaceSession(fixture.config, 1000);
  for (const [stationId, secret, timestamp] of [
    ["station_one", fixture.secrets.stationOne, 2000],
    ["station_two", fixture.secrets.stationTwo, 3000],
    ["finish_test", fixture.secrets.finish, 5000]
  ]) {
    session = (await processStationQr({
      payload: payload("https://example.org/", fixture.config.raceId, stationId, secret),
      session,
      timestamp
    })).session;
  }
  assert.equal(validateStoredSession(session), true);

  await saveParticipantSession(session, indexedDBApi);
  const restored = await loadParticipantSession(indexedDBApi);
  assert.equal(restored.status, "completed");
  assert.equal(restored.totalElapsedMs, 4000);
  assert.equal(restored.configuration.raceId, fixture.config.raceId);

  await resetParticipantSession(indexedDBApi);
  assert.equal(await loadParticipantSession(indexedDBApi), null);
});

test("stored race snapshot supports offline scans and completion without published config", async () => {
  const { config, secrets } = await createTestConfig();
  const indexedDBApi = createFakeIndexedDb();
  const start = await processStartQr({
    payload: payload("https://example.org/", config.raceId, "start_test", secrets.start),
    config,
    timestamp: 1000
  });
  await saveParticipantSession(start.session, indexedDBApi);

  let session = await loadParticipantSession(indexedDBApi);
  for (const [stationId, secret, timestamp] of [
    ["station_one", secrets.stationOne, 2000],
    ["station_two", secrets.stationTwo, 3000],
    ["finish_test", secrets.finish, 5000]
  ]) {
    session = (await processStationQr({
      payload: payload("https://example.org/", config.raceId, stationId, secret),
      session,
      timestamp
    })).session;
    await saveParticipantSession(session, indexedDBApi);
    session = await loadParticipantSession(indexedDBApi);
  }

  assert.equal(session.status, "completed");
  assert.equal(session.configuration.raceId, config.raceId);
  assert.equal(validateStoredSession(session), true);
});

test("corrupted participant data is rejected without deleting its stored record", async () => {
  const { config } = await createTestConfig();
  const indexedDBApi = createFakeIndexedDb();
  const corrupted = createRaceSession(config, 1000);
  corrupted.configuration.stations[1].name = "";
  await saveParticipantSession(corrupted, indexedDBApi);

  const loaded = await loadParticipantSession(indexedDBApi);
  assert.equal(validateStoredSession(loaded), false);
  assert.equal((await loadParticipantSession(indexedDBApi)).configuration.stations[1].name, "");
});

test("IndexedDB load distinguishes a missing session from interrupted storage operations", async () => {
  const missingDatabase = createFakeIndexedDb();
  assert.equal(await loadParticipantSession(missingDatabase), null);

  await assert.rejects(
    loadParticipantSession(createFakeIndexedDb({ failReads: true })),
    /read failed/
  );
  await assert.rejects(
    saveParticipantSession(
      createRaceSession((await createTestConfig()).config, 1000),
      createFakeIndexedDb({ failWrites: true })
    ),
    (error) => error.name === "QuotaExceededError"
  );
});

test("station progress is restored after reload and finishes at the correct total", async () => {
  const fixture = await createTestConfig();
  const indexedDBApi = createFakeIndexedDb();
  let session = createRaceSession(fixture.config, 1000);

  const firstStation = await processStationQr({
    payload: payload(
      "https://example.org/",
      fixture.config.raceId,
      "station_one",
      fixture.secrets.stationOne
    ),
    session,
    timestamp: 2000
  });
  session = firstStation.session;
  await saveParticipantSession(session, indexedDBApi);

  session = await loadParticipantSession(indexedDBApi);
  assert.deepEqual(getStationProgress(
    session.configuration,
    session.completedStations
  ), { completed: 1, total: 3 });

  const secondStation = await processStationQr({
    payload: payload(
      "https://example.org/",
      fixture.config.raceId,
      "station_two",
      fixture.secrets.stationTwo
    ),
    session,
    timestamp: 3000
  });
  const finish = await processStationQr({
    payload: payload(
      "https://example.org/",
      fixture.config.raceId,
      "finish_test",
      fixture.secrets.finish
    ),
    session: secondStation.session,
    timestamp: 4000
  });
  await saveParticipantSession(finish.session, indexedDBApi);

  const restoredCompletedSession = await loadParticipantSession(indexedDBApi);
  assert.equal(restoredCompletedSession.status, "completed");
  assert.deepEqual(getStationProgress(
    restoredCompletedSession.configuration,
    restoredCompletedSession.completedStations
  ), { completed: 3, total: 3 });
});
