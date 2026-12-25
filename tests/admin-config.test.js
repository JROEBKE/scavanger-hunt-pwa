import test from "node:test";
import assert from "node:assert/strict";

import {
  DraftStorageError,
  DRAFT_STORAGE_KEY,
  createDraftFromPublished,
  deepClone,
  loadDraft,
  loadDraftRecord,
  loadPublishedConfiguration,
  normalizeStationNames,
  publishedConfigurationChanged,
  removeIntermediateStation,
  resetToPublished,
  saveDraft,
  setRaceName,
  setIntermediateStationCount,
  validateAdministrationDraft
} from "../src/admin-config.js";

const published = {
  schemaVersion: "1.0",
  raceId: "example-race-2026",
  name: "Beispiel-Schnitzeljagd",
  isSample: true,
  maxDurationMinutes: null,
  stations: [
    {
      id: "start",
      kind: "start",
      name: "Start",
      description: "Beginne hier.",
      secretCommitment: "0".repeat(64)
    },
    {
      id: "station-1",
      kind: "station",
      name: "Station 1",
      description: "Erste Station.",
      secretCommitment: "1".repeat(64)
    },
    {
      id: "finish",
      kind: "finish",
      name: "Ziel",
      description: "Hier endet die Runde.",
      secretCommitment: "2".repeat(64)
    }
  ]
};

function createMemoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    }
  };
}

test("loading existing configuration validates and loads it", async () => {
  const config = await loadPublishedConfiguration(async (url, options) => {
    assert.equal(url, "./race.config.json");
    assert.equal(options.cache, "no-store");
    return {
      ok: true,
      json: async () => deepClone(published)
    };
  });

  assert.equal(config.raceId, "example-race-2026");
  assert.equal(config.stations.length, 3);
});

test("adding intermediate stations preserves start and finish", () => {
  const draft = createDraftFromPublished(published);
  setIntermediateStationCount(draft, 3);

  assert.equal(draft.stations.filter((station) => station.kind === "station").length, 3);
  assert.equal(draft.stations[0].kind, "start");
  assert.equal(draft.stations.at(-1).kind, "finish");
});

test("removing an intermediate station removes only that station", () => {
  const draft = createDraftFromPublished(published);
  setIntermediateStationCount(draft, 3);
  removeIntermediateStation(draft, "draft-station-2");

  assert.equal(draft.stations.filter((station) => station.kind === "station").length, 2);
  assert.equal(draft.stations.some((station) => station.id === "draft-station-2"), false);
});

test("station numbering renumbers default names automatically", () => {
  const draft = createDraftFromPublished(published);
  setIntermediateStationCount(draft, 4);
  draft.stations[3].name = "Station 3";
  removeIntermediateStation(draft, "draft-station-2");
  normalizeStationNames(draft);

  assert.deepEqual(
    draft.stations
      .filter((station) => station.kind === "station")
      .map((station) => station.name),
    ["Station 1", "Station 2", "Station 3"]
  );
});

test("default station names are Start, Station 1, and Ziel", () => {
  const draft = createDraftFromPublished(published);
  setIntermediateStationCount(draft, 1);

  assert.equal(draft.stations[0].name, "Start");
  assert.equal(draft.stations[1].name, "Station 1");
  assert.equal(draft.stations[2].name, "Ziel");
});

test("description length over 250 characters is rejected", () => {
  const draft = createDraftFromPublished(published);
  draft.stations[1].description = "x".repeat(251);

  assert.ok(validateAdministrationDraft(draft).some((error) =>
    error.includes("höchstens 250 Zeichen")
  ));
});

test("maximum duration must be null or a positive integer", () => {
  const draft = createDraftFromPublished(published);
  draft.maxDurationMinutes = 0;
  assert.ok(validateAdministrationDraft(draft).some((error) =>
    error.includes("positive ganze Zahl")
  ));

  draft.maxDurationMinutes = 1.5;
  assert.ok(validateAdministrationDraft(draft).some((error) =>
    error.includes("positive ganze Zahl")
  ));

  draft.maxDurationMinutes = null;
  assert.deepEqual(validateAdministrationDraft(draft), []);
});

test("draft changes persist locally and load again", () => {
  const storage = createMemoryStorage();
  const draft = createDraftFromPublished(published);
  draft.name = "Lokaler Entwurf";
  saveDraft(storage, draft);

  assert.equal(typeof storage.getItem(DRAFT_STORAGE_KEY), "string");
  assert.equal(loadDraft(storage).name, "Lokaler Entwurf");
});

test("resetting discards local draft and restores published configuration", () => {
  const storage = createMemoryStorage();
  const draft = createDraftFromPublished(published);
  draft.maxDurationMinutes = 90;
  saveDraft(storage, draft);

  const restored = resetToPublished(storage, published);

  assert.equal(loadDraft(storage), null);
  assert.equal(restored.maxDurationMinutes, null);
  assert.equal(restored.stations.length, published.stations.length);
});

test("race name is persisted with draft", () => {
  const storage = createMemoryStorage();
  const draft = createDraftFromPublished(published);
  setRaceName(draft, "Neue Schnitzeljagd");
  saveDraft(storage, draft, published);

  assert.equal(loadDraft(storage).name, "Neue Schnitzeljagd");
});

test("administration race-name workflow changes, saves, reloads, and resets", () => {
  const storage = createMemoryStorage();
  const draft = createDraftFromPublished(published);
  const raceNameInput = { value: published.name };

  raceNameInput.value = "Bearbeitete Schnitzeljagd";
  setRaceName(draft, raceNameInput.value);
  assert.deepEqual(validateAdministrationDraft(draft), []);
  saveDraft(storage, draft, published);

  const reloaded = loadDraft(storage);
  assert.equal(reloaded.name, "Bearbeitete Schnitzeljagd");

  const restored = resetToPublished(storage, published);
  assert.equal(restored.name, published.name);
});

test("empty race name is rejected", () => {
  const draft = createDraftFromPublished(published);
  draft.name = " ";
  assert.ok(validateAdministrationDraft(draft).some((error) =>
    error.includes("Name der Schnitzeljagd")
  ));
});

test("published configuration conflict is detected", () => {
  const draft = createDraftFromPublished(published);
  const baseline = deepClone(published);
  const changedPublished = deepClone(published);
  changedPublished.name = "Neu veröffentlichte Schnitzeljagd";

  assert.equal(
    publishedConfigurationChanged(changedPublished, baseline),
    true
  );
  assert.equal(
    publishedConfigurationChanged(published, baseline),
    false
  );
});

test("saved draft record retains its published baseline", () => {
  const storage = createMemoryStorage();
  const draft = createDraftFromPublished(published);
  draft.name = "Lokaler Name";
  const record = saveDraft(storage, draft, published);

  assert.equal(record.version, 1);
  assert.deepEqual(record.publishedBaseline, published);
  assert.equal(loadDraft(storage).name, "Lokaler Name");
});

test("missing saved draft returns null", () => {
  const storage = createMemoryStorage();
  assert.equal(loadDraftRecord(storage), null);
});

test("corrupted saved draft is rejected and removed", () => {
  const storage = createMemoryStorage({
    [DRAFT_STORAGE_KEY]: "{not valid json"
  });

  assert.throws(
    () => loadDraftRecord(storage),
    (error) =>
      error instanceof DraftStorageError &&
      error.code === "corrupt"
  );
  assert.equal(storage.getItem(DRAFT_STORAGE_KEY), null);
});

test("saved draft with invalid administration data is rejected", () => {
  const storage = createMemoryStorage();
  const invalidRecord = {
    version: 1,
    savedAt: "2026-12-25T00:00:00.000Z",
    publishedBaseline: published,
    draft: {
      ...published,
      name: ""
    }
  };
  storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(invalidRecord));

  assert.throws(
    () => loadDraftRecord(storage),
    (error) => error instanceof DraftStorageError
  );
  assert.equal(storage.getItem(DRAFT_STORAGE_KEY), null);
});

test("draft save failure is surfaced by storage exception", () => {
  const storage = {
    setItem() {
      throw new Error("Speicher voll");
    }
  };
  const draft = createDraftFromPublished(published);

  assert.throws(
    () => saveDraft(storage, draft, published),
    /Speicher voll/
  );
});
