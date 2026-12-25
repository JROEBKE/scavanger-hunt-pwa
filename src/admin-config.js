export const DRAFT_STORAGE_KEY = "schnitzeljagd.admin.draft.v1";
export const DRAFT_STORAGE_VERSION = 1;

export class DraftStorageError extends Error {
  constructor(code) {
    super(code);
    this.name = "DraftStorageError";
    this.code = code;
  }
}

export function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function setRaceName(draft, name) {
  draft.name = name;
  return draft;
}

export function loadPublishedConfiguration(fetchImplementation = fetch) {
  return fetchImplementation("./race.config.json", { cache: "no-store" })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return response.json();
    });
}

export function createDraftFromPublished(published) {
  if (!published || typeof published !== "object") {
    throw new TypeError("Die veröffentlichte Konfiguration ist ungültig.");
  }

  const draft = deepClone(published);
  let start = draft.stations.find((station) => station.kind === "start");
  let finish = draft.stations.find((station) => station.kind === "finish");

  if (!start) {
    start = {
      id: "start",
      kind: "start",
      name: "Start",
      description: "",
      secretCommitment: ""
    };
  }
  if (!finish) {
    finish = {
      id: "finish",
      kind: "finish",
      name: "Ziel",
      description: "",
      secretCommitment: ""
    };
  }

  start.name = start.name || "Start";
  finish.name = finish.name || "Ziel";
  draft.stations = [
    start,
    ...draft.stations.filter((station) => station.kind === "station"),
    finish
  ];

  normalizeStationNames(draft);
  return draft;
}

export function normalizeStationNames(draft) {
  const intermediateStations = draft.stations.filter((station) =>
    station.kind === "station"
  );

  intermediateStations.forEach((station, index) => {
    const name = typeof station.name === "string" ? station.name.trim() : "";
    if (name === "" || /^Station \d+$/.test(name)) {
      station.name = `Station ${index + 1}`;
    }
  });
  return draft;
}

export function setIntermediateStationCount(draft, count) {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError("Die Anzahl Zwischenstationen muss eine nicht-negative ganze Zahl sein.");
  }

  const start = draft.stations.find((station) => station.kind === "start");
  const finish = draft.stations.find((station) => station.kind === "finish");
  const existing = draft.stations.filter((station) => station.kind === "station");

  while (existing.length < count) {
    const index = existing.length + 1;
    existing.push({
      id: `draft-station-${index}`,
      kind: "station",
      name: `Station ${index}`,
      description: "",
      secretCommitment: ""
    });
  }

  if (existing.length > count) {
    existing.length = count;
  }

  draft.stations = [start, ...existing, finish].filter(Boolean);
  normalizeStationNames(draft);
  return draft;
}

export function removeIntermediateStation(draft, stationId) {
  draft.stations = draft.stations.filter((station) =>
    station.kind !== "station" || station.id !== stationId
  );
  normalizeStationNames(draft);
  return draft;
}

export function validateAdministrationDraft(draft) {
  const errors = [];

  if (!draft || typeof draft !== "object") {
    return ["Der Entwurf ist ungültig."];
  }
  if (typeof draft.name !== "string" || draft.name.trim() === "") {
    errors.push("Der Name der Schnitzeljagd darf nicht leer sein.");
  }

  const intermediateStations = draft.stations
    ? draft.stations.filter((station) => station.kind === "station")
    : [];

  const start = draft.stations?.find((station) => station.kind === "start");
  const finish = draft.stations?.find((station) => station.kind === "finish");

  if (!start || typeof start.name !== "string" || start.name.trim() === "") {
    errors.push("Der Name der Startstation darf nicht leer sein.");
  }
  if (!finish || typeof finish.name !== "string" || finish.name.trim() === "") {
    errors.push("Der Name der Zielstation darf nicht leer sein.");
  }

  for (const station of [start, finish, ...intermediateStations].filter(Boolean)) {
    if (typeof station.name !== "string" || station.name.trim() === "") {
      errors.push("Alle Stationsnamen dürfen nicht leer sein.");
    }
    if (
      typeof station.description !== "string" ||
      station.description.length > 250
    ) {
      errors.push(
        `Die Beschreibung von "${station.name || "Station"}" darf höchstens 250 Zeichen lang sein.`
      );
    }
  }

  if (
    draft.maxDurationMinutes !== null &&
    (
      !Number.isInteger(draft.maxDurationMinutes) ||
      draft.maxDurationMinutes <= 0
    )
  ) {
    errors.push("Die maximale Dauer muss leer oder eine positive ganze Zahl sein.");
  }

  return errors;
}

export function saveDraft(storage, draft, publishedBaseline = null) {
  const record = {
    version: DRAFT_STORAGE_VERSION,
    savedAt: new Date().toISOString(),
    publishedBaseline: deepClone(publishedBaseline),
    draft: deepClone(draft)
  };
  storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(record));
  return deepClone(record);
}

export function loadDraftRecord(storage) {
  const stored = storage.getItem(DRAFT_STORAGE_KEY);
  if (!stored) {
    return null;
  }

  try {
    const record = JSON.parse(stored);
    let normalizedRecord;

    if (
      record &&
      record.version === DRAFT_STORAGE_VERSION &&
      record.draft &&
      typeof record.draft === "object"
    ) {
      normalizedRecord = record;
    } else if (
      record &&
      typeof record === "object" &&
      !Object.prototype.hasOwnProperty.call(record, "draft")
    ) {
      // Read legacy plain drafts only when they have a valid administration shape.
      normalizedRecord = {
        version: DRAFT_STORAGE_VERSION,
        savedAt: null,
        publishedBaseline: null,
        draft: record
      };
    } else {
      throw new DraftStorageError("corrupt");
    }

    if (
      !normalizedRecord.draft ||
      !Array.isArray(normalizedRecord.draft.stations) ||
      validateAdministrationDraft(normalizedRecord.draft).length > 0
    ) {
      throw new DraftStorageError("corrupt");
    }

    return normalizedRecord;
  } catch {
    if (stored) {
      storage.removeItem(DRAFT_STORAGE_KEY);
    }
    throw new DraftStorageError("corrupt");
  }
}

export function loadDraft(storage) {
  return loadDraftRecord(storage)?.draft ?? null;
}

export function discardDraft(storage) {
  storage.removeItem(DRAFT_STORAGE_KEY);
}

export function resetToPublished(storage, published) {
  discardDraft(storage);
  return createDraftFromPublished(published);
}

export function draftsDiffer(published, draft) {
  return JSON.stringify(published) !== JSON.stringify(draft);
}

export function publishedConfigurationChanged(published, publishedBaseline) {
  if (!publishedBaseline) {
    return false;
  }
  return JSON.stringify(published) !== JSON.stringify(publishedBaseline);
}

export function createDraftFingerprint(draft) {
  if (!draft || typeof draft !== "object") {
    return "";
  }
  return JSON.stringify({
    name: typeof draft.name === "string" ? draft.name.trim() : "",
    maxDurationMinutes: draft.maxDurationMinutes,
    stations: Array.isArray(draft.stations)
      ? draft.stations.map((station) => ({
          kind: station.kind,
          name: typeof station.name === "string" ? station.name.trim() : "",
          description: typeof station.description === "string"
            ? station.description
            : ""
        }))
      : []
  });
}
