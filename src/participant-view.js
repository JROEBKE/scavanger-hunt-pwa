import {
  calculateElapsed,
  calculateMaximumDurationExceeded,
  getStationProgress
} from "./race-state.js";

export function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export function formatTimestamp(timestamp, locale = "de-DE") {
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(timestamp));
}

export function createParticipantViewModel(session, now = Date.now()) {
  if (!session || session.status === "not_started") {
    return {
      view: "not-started",
      stations: [],
      history: [],
      progress: { completed: 0, total: 0 },
      elapsedMs: 0,
      timeLimit: null
    };
  }

  const completedIds = new Set(session.completedStations);
  const intermediateCount = session.configuration.stations.filter(
    (station) => station.kind === "station"
  ).length;
  const stations = session.configuration.stations
    .filter((station) => station.kind === "station" || station.kind === "finish")
    .map((station) => ({
      id: station.id,
      kind: station.kind,
      number: Number.isInteger(station.number)
        ? station.number
        : station.kind === "finish"
          ? intermediateCount + 1
          : null,
      name: station.name,
      description: station.description,
      completed: completedIds.has(station.id)
    }));

  const startStation = session.configuration.stations.find(
    (station) => station.kind === "start"
  );
  const history = [{
    kind: "start",
    stationId: startStation?.id ?? null,
    stationName: startStation?.name ?? "Start",
    timestamp: session.startTimestamp,
    sectionDurationMs: null,
    totalElapsedMs: 0
  }];
  let previousTimestamp = session.startTimestamp;

  for (const scan of session.scans) {
    const station = session.configuration.stations.find(
      (item) => item.id === scan.stationId
    );
    if (!station || station.kind === "start") {
      continue;
    }

    history.push({
      kind: station.kind,
      stationId: station.id,
      stationName: station.name,
      timestamp: scan.timestamp,
      sectionDurationMs: Math.max(0, scan.timestamp - previousTimestamp),
      totalElapsedMs: calculateElapsed(session.startTimestamp, scan.timestamp)
    });
    previousTimestamp = scan.timestamp;
  }

  const progress = getStationProgress(
    session.configuration,
    session.completedStations
  );
  const elapsedMs = session.status === "completed" &&
    Number.isFinite(session.totalElapsedMs)
    ? session.totalElapsedMs
    : calculateElapsed(session.startTimestamp, now);
  const maximumDurationMinutes = session.configuration.maxDurationMinutes;
  const timeLimit = maximumDurationMinutes === null
    ? null
    : {
      exceeded: session.status === "completed"
        ? Boolean(session.maximumDurationExceeded)
        : calculateMaximumDurationExceeded(session, now),
      remainingMs: Math.max(
        0,
        maximumDurationMinutes * 60 * 1000 - elapsedMs
      )
    };

  return {
    view: session.status === "completed" ? "completed" : "running",
    raceName: session.configuration.name,
    raceId: session.raceId,
    startTimestamp: session.startTimestamp,
    finishTimestamp: session.finishTimestamp,
    status: session.status,
    stations,
    history,
    progress,
    elapsedMs,
    timeLimit
  };
}
