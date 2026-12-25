import { strings } from "./ui/strings.js";
import { validateRaceConfig } from "./race-config.js";
import { parseQrPayloadUrl } from "./qr-payload.js";
import {
  processStartQr,
  processStationQr,
  RaceEngineError
} from "./race-engine.js";
import {
  loadParticipantSession,
  saveParticipantSession,
  resetParticipantSession
} from "./participant-store.js";
import { validateStoredSession, calculateElapsed } from "./race-state.js";
import { createElapsedTicker, syncElapsedTicker } from "./elapsed-ticker.js";

const status = document.querySelector("#status");
const raceDetails = document.querySelector("#race-details");
const raceName = document.querySelector("#race-name");
const stationCount = document.querySelector("#station-count");
const participantRaceId = document.querySelector("#participant-race-id");
const participantStatus = document.querySelector("#participant-status");
const completedCount = document.querySelector("#completed-count");
const elapsedDuration = document.querySelector("#elapsed-duration");
const resetRaceButton = document.querySelector("#reset-race");

let activeSession = null;
let publishedConfig = null;
const elapsedTicker = createElapsedTicker({
  onTick: (elapsedMs) => {
    elapsedDuration.textContent = `Verstrichene Zeit: ${formatDuration(elapsedMs)}`;
  }
});

function formatDuration(milliseconds) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function renderParticipantSession() {
  if (!activeSession) {
    elapsedTicker.stop();
    raceDetails.hidden = true;
    resetRaceButton.hidden = true;
    return;
  }

  raceDetails.hidden = false;
  raceName.textContent = activeSession.configuration.name;
  stationCount.textContent = strings.stationCount(
    activeSession.configuration.stations.length
  );
  participantRaceId.textContent = `Race-ID: ${activeSession.raceId}`;
  participantStatus.textContent = activeSession.status === "completed"
    ? "Status: Abgeschlossen"
    : "Status: Laufend";
  completedCount.textContent =
    `Abgeschlossene Stationen: ${activeSession.completedStations.length}`;

  const elapsedMs = activeSession.status === "completed" &&
    Number.isFinite(activeSession.totalElapsedMs)
    ? activeSession.totalElapsedMs
    : calculateElapsed(activeSession.startTimestamp, Date.now());
  elapsedDuration.textContent =
    `Verstrichene Zeit: ${formatDuration(elapsedMs)}`;
  syncElapsedTicker(elapsedTicker, activeSession);
  resetRaceButton.hidden = false;
}

function showParticipantError(error) {
  if (error instanceof RaceEngineError) {
    status.textContent = error.message;
  } else {
    console.error(error);
    status.textContent =
      "Die lokale Schnitzeljagd konnte nicht verarbeitet werden.";
  }
}

async function loadRaceConfig() {
  try {
    const response = await fetch("./race.config.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const config = await response.json();
    const validation = validateRaceConfig(config);

    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }
    publishedConfig = config;
    return config;
  } catch (error) {
    console.error(error);
    status.textContent = strings.configLoadError;
    return null;
  }
}

async function processUrlPayload() {
  const parsed = parseQrPayloadUrl(window.location.href);
  if (!parsed) {
    return false;
  }

  try {
    if (activeSession) {
      const result = await processStationQr({
        payload: window.location.href,
        session: activeSession,
        timestamp: Date.now()
      });
      if (result.changed) {
        await saveParticipantSession(result.session);
        activeSession = result.session;
      }
      if (parsed.stationIdentifier === activeSession.configuration.stations.find(
        (station) => station.kind === "start"
      )?.id) {
        status.textContent = "Der START-QR-Code wurde bereits verwendet. Der Timer wurde nicht neu gestartet.";
      } else if (result.changed) {
        status.textContent = "Stationsscan erfolgreich gespeichert.";
      } else {
        status.textContent = "Diese Station wurde bereits gezählt.";
      }
      renderParticipantSession();
      return true;
    }

    if (!publishedConfig) {
      throw new RaceEngineError(
        "config-unavailable",
        "Die Konfiguration konnte nicht geladen werden."
      );
    }
    const result = await processStartQr({
      payload: window.location.href,
      config: publishedConfig,
      existingSession: null,
      timestamp: Date.now()
    });
    await saveParticipantSession(result.session);
    activeSession = result.session;
    status.textContent = "Schnitzeljagd gestartet.";
    renderParticipantSession();
    return true;
  } catch (error) {
    showParticipantError(error);
    return true;
  }
}

async function initializeParticipant() {
  try {
    const storedSession = await loadParticipantSession();
    if (storedSession) {
      if (!validateStoredSession(storedSession)) {
        await resetParticipantSession();
        status.textContent =
          "Die gespeicherte Schnitzeljagd war beschädigt und wurde zurückgesetzt.";
      } else {
        activeSession = storedSession;
        renderParticipantSession();
        status.textContent =
          activeSession.status === "completed"
            ? "Gespeicherte Schnitzeljagd wiederhergestellt."
            : "Aktive Schnitzeljagd wiederhergestellt.";
      }
    } else {
      raceDetails.hidden = true;
      status.textContent =
        "Scanne den ersten QR-Code, um loszulegen.";
    }
  } catch (error) {
    console.error(error);
    status.textContent =
      "Der lokale Fortschritt konnte nicht geladen werden.";
  }

  await loadRaceConfig();

  if (activeSession) {
    const raceConfigName = activeSession.configuration.name;
    raceName.textContent = raceConfigName;
  } else if (publishedConfig) {
    raceDetails.hidden = false;
    raceName.textContent = publishedConfig.name;
    stationCount.textContent = strings.stationCount(publishedConfig.stations.length);
  }

  await processUrlPayload();
}

resetRaceButton.addEventListener("click", async () => {
  try {
    await resetParticipantSession();
    activeSession = null;
    elapsedTicker.stop();
    raceDetails.hidden = true;
    status.textContent =
      "Lokale Schnitzeljagd zurückgesetzt. Scanne den START-QR-Code für einen neuen Lauf.";
  } catch (error) {
    console.error(error);
    status.textContent =
      "Die lokale Schnitzeljagd konnte nicht zurückgesetzt werden.";
  }
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Service-Worker-Registrierung fehlgeschlagen", error);
    });
  });
}

initializeParticipant();
