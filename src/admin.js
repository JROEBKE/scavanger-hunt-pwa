import {
  createDraftFromPublished,
  deepClone,
  DraftStorageError,
  draftsDiffer,
  loadDraftRecord,
  loadPublishedConfiguration,
  publishedConfigurationChanged,
  removeIntermediateStation,
  resetToPublished,
  saveDraft,
  setRaceName,
  setIntermediateStationCount,
  validateAdministrationDraft
} from "./admin-config.js";
import { validateRaceConfig } from "./race-config.js";
import { adminStrings } from "./ui/admin-strings.js";
import { generateRaceSnapshot } from "./race-generation.js";
import { isSnapshotOutdated } from "./race-generation.js";
import { renderQrToCanvas } from "./qr-renderer.js";
import { downloadQrPdf } from "./pdf-export.js";
import { getApplicationBaseUrl } from "./qr-payload.js";
import { strings } from "./ui/strings.js";
import { registerServiceWorkerUpdates } from "./service-worker-updates.js";
import {
  createRaceConfigJson,
  downloadTextFile
} from "./config-download.js";

const form = document.querySelector("#admin-form");
const stationCountInput = document.querySelector("#station-count");
const maxDurationInput = document.querySelector("#max-duration");
const raceNameInput = document.querySelector("#race-name");
const startNameInput = document.querySelector("#start-name");
const startDescriptionInput = document.querySelector("#start-description");
const finishNameInput = document.querySelector("#finish-name");
const finishDescriptionInput = document.querySelector("#finish-description");
const intermediateStationsContainer = document.querySelector("#intermediate-stations");
const draftStatus = document.querySelector("#draft-status");
const saveStatus = document.querySelector("#save-status");
const errorSummary = document.querySelector("#form-errors");
const publishedRaceId = document.querySelector("#published-race-id");
const publishedRaceName = document.querySelector("#published-race-name");

let publishedConfig = null;
let draft = null;
let storedDraftRecord = null;
let dirty = false;
let generatedSnapshot = null;
const generationStatus = document.querySelector("#generation-status");
const generationActions = document.querySelector("#generation-actions");
const qrPreviews = document.querySelector("#qr-previews");
const updateNotice = document.querySelector("#update-notice");
const updateMessage = document.querySelector("#update-message");
const updateApplication = document.querySelector("#update-application");

function getStart(draftValue) {
  return draftValue.stations.find((station) => station.kind === "start");
}

function getFinish(draftValue) {
  return draftValue.stations.find((station) => station.kind === "finish");
}

function getIntermediate(draftValue) {
  return draftValue.stations.filter((station) => station.kind === "station");
}

function updateStatus() {
  if (!publishedConfig || !draft) {
    return;
  }

  if (draftsDiffer(publishedConfig, draft)) {
    draftStatus.textContent = "Lokaler Entwurf – nicht veröffentlicht";
    draftStatus.className = "status-banner status-draft";
  } else {
    draftStatus.textContent = "Veröffentlichte Konfiguration";
    draftStatus.className = "status-banner status-published";
  }
}

function setSaveStatus(status) {
  saveStatus.textContent = status;
  saveStatus.className = "save-status";
  if (status === adminStrings.unsavedChanges) {
    saveStatus.classList.add("save-status-unsaved");
  } else if (status === adminStrings.saveFailedStatus) {
    saveStatus.classList.add("save-status-error");
  } else {
    saveStatus.classList.add("save-status-saved");
  }
}

function markUnsaved() {
  dirty = true;
  setSaveStatus(adminStrings.unsavedChanges);
  invalidateGeneratedArtifacts();
}

function invalidateGeneratedArtifacts() {
  if (!generatedSnapshot) {
    return;
  }
  generatedSnapshot = null;
  generationActions.hidden = true;
  qrPreviews.replaceChildren();
  generationStatus.textContent =
    "Die zuvor generierte Schnitzeljagd ist veraltet. Bitte erneut generieren.";
  generationStatus.className = "generation-status generation-status-outdated";
}

raceNameInput.addEventListener("input", () => {
  if (draft) {
    setRaceName(draft, raceNameInput.value);
  }
  markUnsaved();
});

function updateConflictWarning() {
  const conflict = document.querySelector("#configuration-conflict");
  if (
    storedDraftRecord &&
    publishedConfigurationChanged(
      publishedConfig,
      storedDraftRecord.publishedBaseline
    )
  ) {
    conflict.hidden = false;
  } else {
    conflict.hidden = true;
  }
}

function updateCharacterCount(input, countElement) {
  countElement.textContent = String(input.value.length);
}

function renderIntermediateStations() {
  intermediateStationsContainer.replaceChildren();

  getIntermediate(draft).forEach((station, index) => {
    const stationElement = document.createElement("article");
    stationElement.className = "station-editor";

    const heading = document.createElement("h3");
    heading.textContent = `Zwischenstation ${index + 1}`;

    const nameField = document.createElement("div");
    nameField.className = "field";
    const nameLabel = document.createElement("label");
    nameLabel.htmlFor = `station-name-${index}`;
    nameLabel.textContent = "Stationsname";
    const nameInput = document.createElement("input");
    nameInput.id = `station-name-${index}`;
    nameInput.type = "text";
    nameInput.required = true;
    nameInput.value = station.name;
    nameInput.dataset.stationId = station.id;
    nameInput.dataset.field = "name";
    nameField.append(nameLabel, nameInput);

    const descriptionField = document.createElement("div");
    descriptionField.className = "field";
    const descriptionLabel = document.createElement("label");
    descriptionLabel.htmlFor = `station-description-${index}`;
    descriptionLabel.textContent = "Beschreibung";
    const descriptionInput = document.createElement("textarea");
    descriptionInput.id = `station-description-${index}`;
    descriptionInput.rows = 3;
    descriptionInput.maxLength = 250;
    descriptionInput.value = station.description || "";
    descriptionInput.dataset.stationId = station.id;
    descriptionInput.dataset.field = "description";

    const count = document.createElement("p");
    count.className = "character-count";
    count.textContent = `${descriptionInput.value.length}/250 Zeichen`;

    descriptionField.append(descriptionLabel, descriptionInput, count);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "danger-button";
    removeButton.dataset.removeStationId = station.id;
    removeButton.textContent = "Diese Station entfernen";

    stationElement.append(heading, nameField, descriptionField, removeButton);
    intermediateStationsContainer.append(stationElement);
  });
}

function renderDraft() {
  const start = getStart(draft);
  const finish = getFinish(draft);

  raceNameInput.value = draft.name || "";
  stationCountInput.value = String(getIntermediate(draft).length);
  maxDurationInput.value = draft.maxDurationMinutes === null
    ? ""
    : String(draft.maxDurationMinutes);
  startNameInput.value = start.name;
  startDescriptionInput.value = start.description || "";
  finishNameInput.value = finish.name;
  finishDescriptionInput.value = finish.description || "";

  updateCharacterCount(startDescriptionInput, document.querySelector("#start-description-count"));
  updateCharacterCount(finishDescriptionInput, document.querySelector("#finish-description-count"));
  renderIntermediateStations();
  updateStatus();
}

function readDraftFromForm() {
  setRaceName(draft, raceNameInput.value);
  getStart(draft).name = startNameInput.value;
  getStart(draft).description = startDescriptionInput.value;
  getFinish(draft).name = finishNameInput.value;
  getFinish(draft).description = finishDescriptionInput.value;

  const durationValue = maxDurationInput.value.trim();
  draft.maxDurationMinutes = durationValue === "" ? null : Number(durationValue);

  for (const input of intermediateStationsContainer.querySelectorAll("[data-station-id]")) {
    const station = getIntermediate(draft).find((item) => item.id === input.dataset.stationId);
    if (station) {
      station[input.dataset.field] = input.value;
    }
  }
}

function showErrors(errors) {
  errorSummary.replaceChildren();
  if (errors.length === 0) {
    errorSummary.hidden = true;
    return;
  }

  const heading = document.createElement("p");
  heading.textContent = "Bitte korrigieren Sie folgende Angaben:";
  const list = document.createElement("ul");
  for (const error of errors) {
    const item = document.createElement("li");
    item.textContent = error;
    list.append(item);
  }
  errorSummary.append(heading, list);
  errorSummary.hidden = false;
  errorSummary.scrollIntoView({ block: "nearest" });
}

function validateDraft() {
  readDraftFromForm();
  const errors = validateAdministrationDraft(draft);
  showErrors(errors);
  updateStatus();
  return errors.length === 0;
}

function persistDraft(showConfirmation = false) {
  readDraftFromForm();
  if (!validateDraft()) {
    setSaveStatus(adminStrings.saveFailedStatus);
    return false;
  }

  try {
    const record = saveDraft(window.localStorage, draft, publishedConfig);
    storedDraftRecord = record;
    dirty = false;
    updateConflictWarning();
    if (showConfirmation) {
      setSaveStatus(adminStrings.draftSaved);
    } else {
      updateStatus();
    }
    return true;
  } catch {
    showErrors([adminStrings.saveFailed]);
    setSaveStatus(adminStrings.saveFailedStatus);
    return false;
  }
}

async function initialize() {
  try {
    publishedConfig = await loadPublishedConfiguration();
    const publishedValidation = validateRaceConfig(publishedConfig);
    if (!publishedValidation.valid) {
      throw new Error(publishedValidation.errors.join(" "));
    }

    publishedRaceId.textContent = publishedConfig.raceId;
    publishedRaceName.textContent = publishedConfig.name;

    let storedRecord;
    try {
      storedRecord = loadDraftRecord(window.localStorage);
    } catch (storageError) {
      if (storageError instanceof DraftStorageError) {
        storedRecord = null;
        draft = createDraftFromPublished(publishedConfig);
        renderDraft();
        draftStatus.textContent = adminStrings.loadingFailed;
        draftStatus.className = "status-banner status-error";
        setSaveStatus(adminStrings.saveFailedStatus);
        showErrors([adminStrings.corruptDraft]);
        return;
      }
      throw new Error(adminStrings.storageUnavailable);
    }

    storedDraftRecord = storedRecord;
    draft = storedRecord?.draft
      ? storedRecord.draft
      : createDraftFromPublished(publishedConfig);
    renderDraft();
    draftStatus.textContent = storedRecord
      ? adminStrings.draftLoaded
      : adminStrings.publishedLoaded;
    setSaveStatus(storedRecord
      ? adminStrings.draftSaved
      : adminStrings.unsavedChanges
    );
    updateConflictWarning();
  } catch (error) {
    console.error(error);
    draftStatus.textContent = adminStrings.loadingFailed;
    draftStatus.className = "status-banner status-error";
    form.querySelectorAll("input, textarea, button").forEach((control) => {
      control.disabled = true;
    });
  }
}

stationCountInput.addEventListener("change", () => {
  if (!draft) {
    return;
  }
  readDraftFromForm();
  const count = stationCountInput.value === "" ? 0 : Number(stationCountInput.value);
  if (!Number.isInteger(count) || count < 0) {
    showErrors(["Die Anzahl Zwischenstationen muss eine nicht-negative ganze Zahl sein."]);
    return;
  }
  setIntermediateStationCount(draft, count);
  renderDraft();
  markUnsaved();
});

document.querySelector("#add-station").addEventListener("click", () => {
  if (!draft) {
    return;
  }
  readDraftFromForm();
  setIntermediateStationCount(draft, getIntermediate(draft).length + 1);
  renderDraft();
  markUnsaved();
});

intermediateStationsContainer.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-station-id]");
  if (!button) {
    return;
  }
  readDraftFromForm();
  removeIntermediateStation(draft, button.dataset.removeStationId);
  renderDraft();
  markUnsaved();
});

intermediateStationsContainer.addEventListener("input", (event) => {
  if (event.target.matches("textarea")) {
    const count = event.target.nextElementSibling;
    if (count?.classList.contains("character-count")) {
      count.textContent = `${event.target.value.length}/250 Zeichen`;
    }
  }
  markUnsaved();
});

[startNameInput, startDescriptionInput, finishNameInput, finishDescriptionInput, maxDurationInput]
  .forEach((input) => {
    input.addEventListener("input", () => {
      if (input === startDescriptionInput) {
        updateCharacterCount(input, document.querySelector("#start-description-count"));
      }
      if (input === finishDescriptionInput) {
        updateCharacterCount(input, document.querySelector("#finish-description-count"));
      }
      markUnsaved();
    });
  });

document.querySelector("#save-draft").addEventListener("click", () => {
  persistDraft(true);
});

document.querySelector("#load-draft").addEventListener("click", () => {
  if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen und den lokal gespeicherten Entwurf laden?")) {
    return;
  }

  let record;
  try {
    record = loadDraftRecord(window.localStorage);
  } catch (storageError) {
    setSaveStatus(adminStrings.saveFailedStatus);
    showErrors([
      storageError instanceof DraftStorageError
        ? adminStrings.corruptDraft
        : adminStrings.storageUnavailable
    ]);
    return;
  }
  if (!record) {
    setSaveStatus(adminStrings.saveFailedStatus);
    showErrors([adminStrings.missingDraft]);
    return;
  }

  storedDraftRecord = record;
  draft = deepClone(record.draft);
  invalidateGeneratedArtifacts();
  dirty = false;
  renderDraft();
  setSaveStatus(adminStrings.draftSaved);
  draftStatus.textContent = adminStrings.draftLoaded;
  updateConflictWarning();
  showErrors([]);
});

document.querySelector("#discard-draft").addEventListener("click", () => {
  if (!publishedConfig) {
    return;
  }
  if (!window.confirm(adminStrings.discardConfirmation)) {
    return;
  }
  draft = resetToPublished(window.localStorage, publishedConfig);
  invalidateGeneratedArtifacts();
  storedDraftRecord = null;
  dirty = false;
  renderDraft();
  draftStatus.textContent = adminStrings.draftDiscarded;
  draftStatus.className = "status-banner status-published";
  setSaveStatus(adminStrings.unsavedChanges);
  showErrors([]);
});

document.querySelector("#continue-draft").addEventListener("click", () => {
  document.querySelector("#configuration-conflict").hidden = true;
  draftStatus.textContent = "Bestehender Entwurf wird weiter bearbeitet.";
  draftStatus.className = "status-banner status-draft";
});

document.querySelector("#load-published").addEventListener("click", () => {
  if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen und die neu veröffentlichte Konfiguration laden?")) {
    return;
  }

  draft = resetToPublished(window.localStorage, publishedConfig);
  invalidateGeneratedArtifacts();
  storedDraftRecord = null;
  dirty = false;
  document.querySelector("#configuration-conflict").hidden = true;
  renderDraft();
  draftStatus.textContent = adminStrings.publishedLoaded;
  draftStatus.className = "status-banner status-published";
  setSaveStatus(adminStrings.unsavedChanges);
  showErrors([]);
});

function renderQrPreviews(snapshot) {
  qrPreviews.replaceChildren();

  for (const artifact of snapshot.qrArtifacts) {
    const card = document.createElement("article");
    card.className = "qr-preview-card";

    const stationLabel =
      artifact.station.kind === "start"
        ? "START"
        : artifact.station.kind === "finish"
          ? "FINISH"
          : `Station ${artifact.station.number}`;

    const heading = document.createElement("h3");
    heading.textContent = `${stationLabel} – ${artifact.station.name}`;

    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      `QR-Code für ${stationLabel}: ${artifact.station.name}`
    );
    renderQrToCanvas(artifact.payload, canvas, 256);

    card.append(heading, canvas);
    qrPreviews.append(card);
  }
}

document.querySelector("#generate-race").addEventListener("click", async () => {
  readDraftFromForm();
  const errors = validateAdministrationDraft(draft);
  showErrors(errors);
  if (errors.length > 0) {
    generationStatus.textContent =
      "Die Schnitzeljagd konnte nicht generiert werden. Bitte korrigieren Sie die Angaben.";
    generationStatus.className = "generation-status generation-status-outdated";
    return;
  }

  generationStatus.textContent = "Schnitzeljagd wird sicher generiert…";
  generationStatus.className = "generation-status";
  generationActions.hidden = true;

  try {
    const baseUrl = getApplicationBaseUrl(window.location);
    const snapshot = await generateRaceSnapshot({
      draft,
      applicationUrl: baseUrl,
      cryptoApi: window.crypto
    });
    const validation = validateRaceConfig(snapshot.config);
    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }

    generatedSnapshot = snapshot;
    generationStatus.textContent =
      "Generierte Schnitzeljagd – noch nicht veröffentlicht.";
    generationStatus.className = "generation-status generation-status-generated";
    generationActions.hidden = false;
    renderQrPreviews(snapshot);
  } catch (error) {
    console.error(error);
    generatedSnapshot = null;
    generationActions.hidden = true;
    qrPreviews.replaceChildren();
    generationStatus.textContent =
      "Die Schnitzeljagd konnte nicht generiert werden. Bitte prüfen Sie Browser-Unterstützung und Angaben.";
    generationStatus.className = "generation-status generation-status-outdated";
  }
});

document.querySelector("#download-config").addEventListener("click", () => {
  if (
    !generatedSnapshot ||
    isSnapshotOutdated(generatedSnapshot, draft)
  ) {
    generationStatus.textContent =
      "Die generierten Dateien sind veraltet. Bitte erneut generieren.";
    return;
  }

  try {
    downloadTextFile({
      text: createRaceConfigJson(generatedSnapshot.config),
      fileName: "race.config.json",
      mimeType: "application/json"
    });
  } catch {
    generationStatus.textContent =
      "Die Konfiguration konnte nicht heruntergeladen werden.";
  }
});

document.querySelector("#download-pdf").addEventListener("click", () => {
  if (
    !generatedSnapshot ||
    isSnapshotOutdated(generatedSnapshot, draft)
  ) {
    generationStatus.textContent =
      "Die generierten Dateien sind veraltet. Bitte erneut generieren.";
    return;
  }

  try {
    downloadQrPdf(generatedSnapshot);
  } catch {
    generationStatus.textContent =
      "Das PDF konnte nicht erstellt oder heruntergeladen werden.";
  }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
});

updateMessage.textContent = strings.updateAvailable;
registerServiceWorkerUpdates({
  noticeElement: updateNotice,
  messageElement: updateMessage,
  updateButton: updateApplication,
  onError: (message) => {
    draftStatus.textContent = message;
    draftStatus.className = "status-banner status-error";
  }
});

initialize();
