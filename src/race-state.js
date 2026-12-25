import { validateRaceConfig } from "./race-config.js";

export const RACE_SESSION_VERSION = 1;

export function createRaceSession(configSnapshot, startTimestamp) {
  if (!validateRaceConfig(configSnapshot).valid) {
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
  if (!validateRaceConfig(session.configuration).valid) {
    return false;
  }
  if (!Number.isFinite(session.startTimestamp)) {
    return false;
  }
  if (session.configuration.raceId !== session.raceId) {
    return false;
  }
  if (
    !Array.isArray(session.completedStations) ||
    !Array.isArray(session.scans) ||
    !Array.isArray(session.sections) ||
    typeof session.maximumDurationExceeded !== "boolean"
  ) {
    return false;
  }
  if (!["not_started", "running", "completed"].includes(session.status)) {
    return false;
  }

  const countableStations = new Map(
    session.configuration.stations
      .filter((station) => station.kind === "station" || station.kind === "finish")
      .map((station) => [station.id, station])
  );
  const completed = new Set(session.completedStations);
  if (
    completed.size !== session.completedStations.length ||
    [...completed].some((stationId) => !countableStations.has(stationId))
  ) {
    return false;
  }

  const scanned = new Set();
  let previousTimestamp = session.startTimestamp;
  for (const [index, scan] of session.scans.entries()) {
    const station = countableStations.get(scan?.stationId);
    if (
      !station ||
      station.kind !== scan.kind ||
      scanned.has(scan.stationId) ||
      !Number.isFinite(scan.timestamp) ||
      scan.timestamp < previousTimestamp ||
      session.completedStations[index] !== scan.stationId
    ) {
      return false;
    }
    const section = session.sections[index];
    if (
      section?.stationId !== scan.stationId ||
      section.durationMs !== scan.timestamp - previousTimestamp
    ) {
      return false;
    }
    scanned.add(scan.stationId);
    previousTimestamp = scan.timestamp;
  }
  if (
    session.sections.length !== session.scans.length ||
    scanned.size !== completed.size ||
    [...completed].some((stationId) => !scanned.has(stationId))
  ) {
    return false;
  }

  const finish = session.configuration.stations.find(
    (station) => station.kind === "finish"
  );
  const finishScanned = scanned.has(finish.id);
  if (session.status === "completed") {
    const allIntermediateVisited = session.configuration.stations
      .filter((station) => station.kind === "station")
      .every((station) => scanned.has(station.id));
    const finishScan = session.scans.at(-1);
    return allIntermediateVisited &&
      finishScan?.stationId === finish.id &&
      session.finishTimestamp === finishScan.timestamp &&
      session.totalElapsedMs === finishScan.timestamp - session.startTimestamp &&
      session.maximumDurationExceeded ===
        calculateMaximumDurationExceeded(session, finishScan.timestamp);
  }

  if (finishScanned || session.finishTimestamp !== null || session.totalElapsedMs !== null) {
    return false;
  }
  return session.status === "running" ||
    (session.scans.length === 0 && completed.size === 0);
}
