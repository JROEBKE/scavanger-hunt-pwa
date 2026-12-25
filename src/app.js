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
import {
  validateStoredSession,
  getStationProgress
} from "./race-state.js";
import {
  createParticipantViewModel,
  formatDuration,
  formatTimestamp
} from "./participant-view.js";
import { createElapsedTicker, syncElapsedTicker } from "./elapsed-ticker.js";
import { CameraScannerError, createCameraScanner } from "./camera-scanner.js";
import { createStatusNotification } from "./status-notification.js";
import { getSuccessfulEventMessage } from "./participant-notifications.js";
import { registerServiceWorkerUpdates } from "./service-worker-updates.js";
import {
  createResultPngBlob,
  downloadResultPng,
  shareResultOrDownload
} from "./result-export.js";

const elements = {
  notification: document.querySelector("#notification"),
  updateNotice: document.querySelector("#update-notice"),
  updateMessage: document.querySelector("#update-message"),
  updateApplication: document.querySelector("#update-application"),
  welcomeView: document.querySelector("#welcome-view"),
  startPrompt: document.querySelector("#start-prompt"),
  scanStart: document.querySelector("#scan-start"),
  storedSessionWarning: document.querySelector("#stored-session-warning"),
  storedSessionWarningMessage: document.querySelector("#stored-session-warning-message"),
  resetCorruptSession: document.querySelector("#reset-corrupt-session"),
  runningView: document.querySelector("#running-view"),
  completedView: document.querySelector("#completed-view"),
  raceName: document.querySelector("#race-name"),
  participantRaceId: document.querySelector("#participant-race-id"),
  elapsedDuration: document.querySelector("#elapsed-duration"),
  completedCount: document.querySelector("#completed-count"),
  timeLimitWarning: document.querySelector("#time-limit-warning"),
  stationOverview: document.querySelector("#station-overview"),
  scanHistory: document.querySelector("#scan-history"),
  completedTitle: document.querySelector("#completed-title"),
  finalDuration: document.querySelector("#final-duration"),
  finalCount: document.querySelector("#final-count"),
  startTime: document.querySelector("#start-time"),
  finishTime: document.querySelector("#finish-time"),
  completedTimeLimit: document.querySelector("#completed-time-limit"),
  completedStationOverview: document.querySelector("#completed-station-overview"),
  completedScanHistory: document.querySelector("#completed-scan-history"),
  runningHistoryDetails: document.querySelector("#scan-history-details"),
  completedHistoryDetails: document.querySelector("#completed-history-details"),
  scannerDialog: document.querySelector("#scanner-dialog"),
  scannerVideo: document.querySelector("#scanner-video"),
  scannerStatus: document.querySelector("#scanner-status"),
  resetDialog: document.querySelector("#reset-dialog"),
  resetWarning: document.querySelector("#reset-warning")
};

function initializeStaticText() {
  const textBySelector = new Map([
    ["#app-heading", strings.appTitle],
    ["#welcome-explanation", strings.participantIntro],
    ["#start-prompt", strings.startScanPrompt],
    ["#scan-start", strings.scanButton],
    ["#update-application", strings.updateAction],
    ["#reset-corrupt-session", strings.resetCorruptSession],
    ["#scan-running", strings.scanButton],
    ["#elapsed-label", strings.elapsedTime],
    ["#station-overview-title", strings.stationOverview],
    ["#final-duration-label", strings.totalDurationLabel],
    ["#completed-stations-title", strings.stationOverview],
    ["#download-result", strings.resultDownload],
    ["#share-result", strings.resultShare],
    ["#reset-running", strings.resetButton],
    ["#reset-completed", strings.resetButton],
    ["#scanner-title", strings.scannerTitle],
    ["#scanner-cancel", strings.scannerCancel],
    ["#reset-title", strings.resetQuestion],
    ["#reset-warning", strings.resetWarning],
    ["#cancel-reset", strings.cancel],
    ["#confirm-reset", strings.confirmReset]
  ]);
  for (const [selector, text] of textBySelector) {
    document.querySelector(selector).textContent = text;
  }
  document.querySelector("#scanner-video")
    .setAttribute("aria-label", strings.cameraPreview);
  document.querySelector(".progress-card").setAttribute("aria-label", strings.progressLabel);
  document.querySelector("#completed-view .progress-card")
    .setAttribute("aria-label", strings.resultLabel);
}

let activeSession = null;
let publishedConfig = null;
let publishedConfigError = strings.configLoadError;
let storedSessionCorrupt = false;
let sessionLoadFailed = false;
let raceConfigRequest = 0;
const statusNotification = createStatusNotification({
  element: elements.notification
});

const elapsedTicker = createElapsedTicker({
  onTick: renderLiveTimer
});

const scanner = createCameraScanner({
  videoElement: elements.scannerVideo,
  onPayload: async (payload) => {
    const accepted = await processQrPayload(payload);
    if (accepted) {
      closeScannerDialog();
    }
    return accepted;
  },
  onStatus: (code) => {
    if (code === "scan-failed") {
      elements.scannerStatus.textContent = strings.scanFailed;
    }
  }
});

function setStatus(message) {
  if (elements.scannerDialog.open && message) {
    elements.scannerStatus.textContent = message;
  }
  statusNotification.show(message);
}

function createTextElement(tagName, text, className = "") {
  const element = document.createElement(tagName);
  element.textContent = text;
  if (className) {
    element.className = className;
  }
  return element;
}

function renderStations(container, stations) {
  container.replaceChildren();
  for (const station of stations) {
    const item = document.createElement("li");
    item.className = station.completed ? "station-completed" : "station-open";

    const nameRow = document.createElement("div");
    nameRow.className = "station-name-row";
    const label = Number.isInteger(station.number)
      ? `${station.number}. `
      : "";
    nameRow.append(
      createTextElement("strong", `${label}${station.name}`),
      createTextElement(
        "span",
        station.completed ? strings.stationCompleted : strings.stationOpen,
        "station-state"
      )
    );
    item.append(nameRow);
    if (station.description) {
      item.append(createTextElement("p", station.description, "station-description"));
    }
    container.append(item);
  }
}

function renderHistory(container, history) {
  container.replaceChildren();
  for (const event of history) {
    const item = document.createElement("li");
    item.append(createTextElement(
      "h3",
      event.kind === "start" ? strings.startEvent : event.stationName
    ));
    item.append(createTextElement("p", formatTimestamp(event.timestamp)));

    if (event.sectionDurationMs !== null) {
      item.append(createTextElement(
        "p",
        strings.sectionTime(formatDuration(event.sectionDurationMs))
      ));
      item.append(createTextElement(
        "p",
        strings.totalTime(formatDuration(event.totalElapsedMs))
      ));
    }
    container.append(item);
  }
}

function renderTimeLimit(target, timeLimit, completed = false) {
  if (!timeLimit) {
    target.hidden = true;
    target.textContent = "";
    target.classList.remove("status-warning", "status-success");
    return;
  }

  target.hidden = false;
  if (timeLimit.exceeded) {
    target.textContent = strings.maximumExceeded;
    target.classList.add("status-warning");
    target.classList.remove("status-success");
    return;
  }

  target.classList.remove("status-warning");
  target.classList.add("status-success");
  target.textContent = completed
    ? strings.maximumMet
    : strings.maximumRemaining(formatDuration(
      Math.max(0, timeLimit.remainingMs ?? 0)
    ));
}

function renderLiveTimer(elapsedMs) {
  if (!activeSession || activeSession.status !== "running") {
    return;
  }

  elements.elapsedDuration.textContent =
    `${strings.elapsedTime}: ${formatDuration(elapsedMs)}`;
  const model = createParticipantViewModel(activeSession, Date.now());
  renderTimeLimit(
    elements.timeLimitWarning,
    model.timeLimit
  );
}

function renderParticipant() {
  const model = createParticipantViewModel(activeSession);
  elements.welcomeView.hidden = model.view !== "not-started";
  elements.runningView.hidden = model.view !== "running";
  elements.completedView.hidden = model.view !== "completed";

  if (model.view === "not-started") {
    elapsedTicker.stop();
    return;
  }

  if (model.view === "running") {
    elements.raceName.textContent = model.raceName;
    elements.participantRaceId.textContent = strings.raceIdentifier(model.raceId);
    elements.elapsedDuration.textContent =
      `${strings.elapsedTime}: ${formatDuration(model.elapsedMs)}`;
    elements.completedCount.textContent = strings.completedStationCount(
      model.progress.completed,
      model.progress.total
    );
    renderStations(elements.stationOverview, model.stations);
    renderHistory(elements.scanHistory, model.history);
    renderTimeLimit(
      elements.timeLimitWarning,
      model.timeLimit
    );
    syncElapsedTicker(elapsedTicker, activeSession);
    return;
  }

  elapsedTicker.stop();
  elements.completedTitle.textContent = model.raceName;
  elements.finalDuration.textContent = formatDuration(model.elapsedMs);
  elements.finalCount.textContent = strings.completedStationCount(
    model.progress.completed,
    model.progress.total
  );
  elements.startTime.textContent = strings.startTime(
    formatTimestamp(model.startTimestamp)
  );
  elements.finishTime.textContent = strings.finishTime(
    formatTimestamp(model.finishTimestamp)
  );
  renderStations(elements.completedStationOverview, model.stations);
  renderHistory(elements.completedScanHistory, model.history);
  renderTimeLimit(
    elements.completedTimeLimit,
    model.timeLimit,
    true
  );
}

function participantErrorMessage(error) {
  if (error instanceof CameraScannerError) {
    return error.message;
  }
  if (!(error instanceof RaceEngineError)) {
    return strings.storageSaveError;
  }
  switch (error.code) {
    case "wrong-race":
      return strings.wrongRace;
    case "unknown-station":
      return strings.unknownStation;
    case "finish-before-stations":
      return strings.earlyFinish;
    case "completed":
      return strings.completed;
    default:
      return strings.invalidQr;
  }
}

async function loadRaceConfig({ reportError = true } = {}) {
  const requestId = ++raceConfigRequest;
  publishedConfig = null;
  publishedConfigError = strings.configLoadError;
  try {
    const response = await fetch("./race.config.json", { cache: "no-store" });
    if (!response.ok) {
      if (reportError && requestId === raceConfigRequest) {
        setStatus(strings.configLoadError);
      }
      return false;
    }
    const config = await response.json();
    const validation = validateRaceConfig(config);
    if (!validation.valid) {
      if (reportError && requestId === raceConfigRequest) {
        setStatus(strings.configLoadError);
      }
      return false;
    }
    if (requestId !== raceConfigRequest) {
      return false;
    }
    publishedConfig = config;
    if (activeSession && activeSession.raceId !== config.raceId) {
      setStatus(strings.newRacePublished);
    }
    return true;
  } catch (error) {
    if (requestId !== raceConfigRequest) {
      return false;
    }
    if (error instanceof TypeError) {
      publishedConfigError = strings.offlineRaceUnavailable;
    }
    if (reportError) {
      setStatus(publishedConfigError);
    }
    return false;
  }
}

async function processQrPayload(payload) {
  if (sessionLoadFailed || storedSessionCorrupt) {
    setStatus(sessionLoadFailed
      ? strings.storageSessionLoadWarning
      : strings.corruptSession);
    return false;
  }

  const parsed = parseQrPayloadUrl(payload);
  if (!parsed) {
    setStatus(strings.invalidQr);
    return false;
  }

  try {
    if (activeSession && activeSession.status !== "not_started") {
      const previousIntermediateCount = activeSession.completedStations.filter(
        (stationId) => activeSession.configuration.stations.find(
          (station) => station.id === stationId
        )?.kind === "station"
      ).length;
      const result = await processStationQr({
        payload,
        session: activeSession,
        timestamp: Date.now()
      });
      if (result.changed) {
        await saveParticipantSession(result.session);
        activeSession = result.session;
        const station = result.session.configuration.stations.find(
          (item) => item.id === parsed.stationIdentifier
        );
        const message = getSuccessfulEventMessage({
          result,
          station,
          previousIntermediateCount
        });
        if (message) {
          setStatus(message);
        }
        renderParticipant();
      } else {
        const startId = activeSession.configuration.stations.find(
          (station) => station.kind === "start"
        )?.id;
        setStatus(parsed.stationIdentifier === startId
          ? strings.startAlreadyUsed
          : strings.duplicateStation);
      }
      return true;
    }

    if (!publishedConfig) {
      throw new RaceEngineError(
        "config-unavailable",
        publishedConfigError
      );
    }
    const result = await processStartQr({
      payload,
      config: publishedConfig,
      timestamp: Date.now()
    });
    await saveParticipantSession(result.session);
    activeSession = result.session;
    renderParticipant();
    const startStation = result.session.configuration.stations.find(
      (station) => station.kind === "start"
    );
    const message = getSuccessfulEventMessage({
      result,
      station: startStation,
      previousIntermediateCount: 0
    });
    if (message) {
      setStatus(message);
    }
    return true;
  } catch (error) {
    const message = error.code === "config-unavailable"
      ? error.message
      : participantErrorMessage(error);
    setStatus(message);
    return false;
  }
}

function hasQrPayloadMarkers(locationLike) {
  const url = new URL(locationLike.href);
  return url.searchParams.has("race") ||
    url.searchParams.has("station") ||
    url.hash.startsWith("#secret=");
}

function removeQrPayloadFromAddressBar() {
  const url = new URL(window.location.href);
  url.searchParams.delete("v");
  url.searchParams.delete("race");
  url.searchParams.delete("station");
  if (url.hash.startsWith("#secret=")) {
    url.hash = "";
  }
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

async function openScanner() {
  elements.scannerStatus.textContent = strings.cameraStarting;
  try {
    elements.scannerDialog.showModal();
    await scanner.start();
  } catch (error) {
    const message = error instanceof CameraScannerError
      ? error.message
      : strings.cameraUnavailable;
    elements.scannerStatus.textContent = message;
    setStatus(message);
  }
}

function closeScannerDialog() {
  scanner.close();
  if (elements.scannerDialog.open) {
    elements.scannerDialog.close();
  }
}

function openResetDialog() {
  elements.resetWarning.textContent = storedSessionCorrupt
    ? strings.corruptSessionResetWarning
    : strings.resetWarning;
  elements.resetDialog.showModal();
}

async function resetRace() {
  try {
    await resetParticipantSession();
    activeSession = null;
    storedSessionCorrupt = false;
    sessionLoadFailed = false;
    elements.storedSessionWarning.hidden = true;
    elements.resetCorruptSession.hidden = true;
    elements.scanStart.disabled = false;
    elapsedTicker.stop();
    renderParticipant();
    void loadRaceConfig();
    setStatus(strings.startScanPrompt);
  } catch {
    setStatus(strings.storageResetError);
  }
}

function updateHistorySummary(details) {
  details.querySelector("summary").textContent = details.open
    ? strings.scanHistoryHide
    : strings.scanHistoryShow;
}

for (const details of [
  elements.runningHistoryDetails,
  elements.completedHistoryDetails
]) {
  details.addEventListener("toggle", () => updateHistorySummary(details));
  updateHistorySummary(details);
}

async function exportResult(share) {
  try {
    const blob = await createResultPngBlob(activeSession);
    if (!share) {
      downloadResultPng(blob);
      setStatus(strings.resultDownloadSuccess);
      return;
    }
    const result = await shareResultOrDownload(blob);
    if (result === "shared") {
      setStatus(strings.resultShareSuccess);
    } else if (result === "downloaded") {
      setStatus(strings.resultShareFallback);
    }
  } catch {
    setStatus(strings.resultExportError);
  }
}

document.querySelector("#scan-start").addEventListener("click", openScanner);
document.querySelector("#scan-running").addEventListener("click", openScanner);
document.querySelector("#scanner-cancel").addEventListener("click", closeScannerDialog);
elements.scannerDialog.addEventListener("cancel", () => scanner.close());
elements.scannerDialog.addEventListener("close", () => scanner.close());
document.querySelector("#reset-running").addEventListener("click", openResetDialog);
document.querySelector("#reset-completed").addEventListener("click", openResetDialog);
document.querySelector("#cancel-reset").addEventListener("click", () => {
  elements.resetDialog.close();
});
document.querySelector("#confirm-reset").addEventListener("click", async () => {
  elements.resetDialog.close();
  await resetRace();
});
elements.resetCorruptSession.addEventListener("click", openResetDialog);
document.querySelector("#download-result").addEventListener("click", () => {
  exportResult(false);
});
document.querySelector("#share-result").addEventListener("click", () => {
  exportResult(true);
});

initializeStaticText();

async function initializeParticipant() {
  const hasPayload = hasQrPayloadMarkers(window.location);
  try {
    const storedSession = await loadParticipantSession();
    if (storedSession) {
      if (!validateStoredSession(storedSession)) {
        storedSessionCorrupt = true;
        elements.storedSessionWarning.hidden = false;
        elements.storedSessionWarningMessage.textContent = strings.corruptSession;
        elements.resetCorruptSession.hidden = false;
        elements.scanStart.disabled = true;
        setStatus(strings.corruptSession);
      } else {
        activeSession = storedSession;
        renderParticipant();
      }
    } else {
      elements.startPrompt.textContent = strings.startScanPrompt;
    }
  } catch {
    sessionLoadFailed = true;
    elements.storedSessionWarning.hidden = false;
    elements.storedSessionWarningMessage.textContent =
      strings.storageSessionLoadWarning;
    elements.scanStart.disabled = true;
    setStatus(strings.storageLoadError);
  }

  if (activeSession) {
    void loadRaceConfig({ reportError: false });
  } else if (!sessionLoadFailed && !storedSessionCorrupt) {
    await loadRaceConfig({ reportError: !hasPayload });
  }
  if (hasPayload) {
    await processQrPayload(window.location.href);
    removeQrPayloadFromAddressBar();
  }
}

elements.updateMessage.textContent = strings.updateAvailable;
registerServiceWorkerUpdates({
  noticeElement: elements.updateNotice,
  messageElement: elements.updateMessage,
  updateButton: elements.updateApplication,
  onError: setStatus
});
window.addEventListener("online", () => {
  if (activeSession || !publishedConfig) {
    void loadRaceConfig({ reportError: !activeSession });
  }
});

initializeParticipant();
