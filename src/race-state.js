export const RACE_SESSION_VERSION = 1;

export function createRaceSession(configSnapshot, startTimestamp) {
  if (!configSnapshot?.raceId || !Array.isArray(configSnapshot.stations)) {
    throw new TypeError("Die Konfiguration ist ungültig.");
  }
  if (!Number.isFinite(startTimestamp)) {
    throw new TypeError("Der Startzeitpunkt ist ungültig.");
  }

  return {
    version: RACE_SESSION_VERSION,
    raceId: configSnapshot.raceId,
    configuration: structuredClone(configSnapshot),
    startTimestamp,
    completedStations: [],
    scans: [],
    sections: [],
    status: "running",
    finishTimestamp: null,
    totalElapsedMs: null,
    maximumDurationExceeded: false
  };
}

export function calculateElapsed(startTimestamp, timestamp) {
  return Math.max(0, timestamp - startTimestamp);
}

export function getStationProgress(configuration, completedStationIds = []) {
  const countableStations = configuration?.stations?.filter(
    (station) => station.kind === "station" || station.kind === "finish"
  ) ?? [];
  const completedIds = new Set(completedStationIds);

  return {
    completed: countableStations.filter((station) => completedIds.has(station.id)).length,
    total: countableStations.length
  };
}

export function calculateMaximumDurationExceeded(session, referenceTimestamp = Date.now()) {
  const minutes = session.configuration.maxDurationMinutes;
  if (minutes === null || !Number.isInteger(minutes) || minutes <= 0) {
    return false;
  }
  const finalTimestamp = session.finishTimestamp ?? referenceTimestamp;
  return referenceTimestamp - session.startTimestamp > minutes * 60 * 1000;
}

export function validateStoredSession(session) {
  if (!session || typeof session !== "object") {
    return false;
  }
  if (session.version !== RACE_SESSION_VERSION) {
    return false;
  }
  if (typeof session.raceId !== "string" || !session.configuration) {
    return false;
  }
  if (!Number.isFinite(session.startTimestamp)) {
    return false;
  }
  if (session.configuration.raceId !== session.raceId) {
    return false;
  }
  if (!Array.isArray(session.completedStations) || !Array.isArray(session.scans)) {
    return false;
  }
  if (!["not_started", "running", "completed"].includes(session.status)) {
    return false;
  }
  return true;
}
