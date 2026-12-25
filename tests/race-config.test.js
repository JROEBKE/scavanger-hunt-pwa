import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  raceIdMatchesConfig,
  validateRaceConfig
} from "../src/race-config.js";

async function loadExampleConfig() {
  const source = await readFile(
    new URL("../race.config.json", import.meta.url),
    "utf8"
  );
  return JSON.parse(source);
}

test("example race config is valid", async () => {
  const config = await loadExampleConfig();
  assert.deepEqual(validateRaceConfig(config), { valid: true, errors: [] });
});

test("config rejects unsupported schema version", async () => {
  const config = await loadExampleConfig();
  config.schemaVersion = "2.0";
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("Schema-Version")));
});

test("config rejects duplicate station IDs", async () => {
  const config = await loadExampleConfig();
  config.stations[1].id = config.stations[0].id;
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("doppelt")));
});

test("config rejects raw station secrets", async () => {
  const config = await loadExampleConfig();
  config.stations[1].secret = "not-public";
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("Roh-Geheimnisse")));
});

test("matching race ID succeeds", async () => {
  const config = await loadExampleConfig();
  assert.equal(raceIdMatchesConfig("example-race-2026", config), true);
});

test("wrong race ID is rejected", async () => {
  const config = await loadExampleConfig();
  assert.equal(raceIdMatchesConfig("different-race-2026", config), false);
});

test("config rejects unknown top-level properties", async () => {
  const config = await loadExampleConfig();
  config.unexpected = true;
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) =>
    error.includes("Unbekannte Konfigurations-Eigenschaft")
  ));
});

test("config rejects unknown station properties", async () => {
  const config = await loadExampleConfig();
  config.stations[1].unexpected = "value";
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) =>
    error.includes("Unbekannte Eigenschaft unexpected")
  ));
});
