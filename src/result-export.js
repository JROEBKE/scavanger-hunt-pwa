import { createParticipantViewModel, formatDuration, formatTimestamp } from "./participant-view.js";
import { strings } from "./ui/strings.js";

const CANVAS_WIDTH = 1080;
const MAX_CANVAS_HEIGHT = 16000;

export async function createResultPngBlob(session, documentApi = globalThis.document) {
  const model = createParticipantViewModel(session);
  if (model.view !== "completed") {
    throw new Error(strings.exportIncomplete);
  }

  const canvas = documentApi.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error(strings.exportUnsupported);
  }

  const historyHeight = model.history.length * 160;
  const stationHeight = model.stations.length * 64;
  const height = Math.min(
    MAX_CANVAS_HEIGHT,
    900 + historyHeight + stationHeight
  );
  if (900 + historyHeight + stationHeight > MAX_CANVAS_HEIGHT) {
    throw new Error(strings.exportTooLarge);
  }

  canvas.width = CANVAS_WIDTH;
  canvas.height = height;
  context.fillStyle = "#f7faf8";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#174a5b";
  context.fillRect(0, 0, canvas.width, 220);
  context.fillStyle = "#ffffff";
  context.font = "700 48px system-ui, sans-serif";
  drawWrappedText(context, model.raceName, 64, 82, CANVAS_WIDTH - 128, 58, 2);
  context.font = "600 30px system-ui, sans-serif";
  context.fillText(strings.exportFinishedStatus, 64, 158);
  context.font = "24px system-ui, sans-serif";
  context.fillText(strings.exportTotalDuration(formatDuration(model.elapsedMs)), 64, 198);

  context.fillStyle = "#18343d";
  context.font = "700 28px system-ui, sans-serif";
  context.fillText(strings.exportTotalDurationLabel, 64, 244);
  context.fillText(
    strings.exportStartTime(formatTimestamp(model.startTimestamp)),
    64,
    274
  );
  context.fillText(
    strings.exportFinishTime(formatTimestamp(model.finishTimestamp)),
    64,
    318
  );
  context.fillText(
    strings.exportStationCount(model.progress.completed, model.progress.total),
    64,
    362
  );
  if (model.timeLimit) {
    context.fillStyle = model.timeLimit.exceeded ? "#912018" : "#18343d";
    context.fillText(
      model.timeLimit.exceeded
        ? strings.maximumExceeded
        : strings.maximumMet,
      64,
      406
    );
  }

  let y = model.timeLimit ? 478 : 442;
  context.fillStyle = "#174a5b";
  context.font = "700 32px system-ui, sans-serif";
  context.fillText(strings.exportStationHeading, 64, y);
  y += 42;
  context.fillStyle = "#18343d";
  context.font = "24px system-ui, sans-serif";
  for (const station of model.stations) {
    const label = Number.isInteger(station.number)
      ? `${station.number}.`
      : "";
    context.fillText(
      `${label}${label ? " " : ""}${strings.exportStationStatus(
        station.name,
        station.completed ? strings.exportCompletedState : strings.exportOpenState
      )}`,
      64,
      y
    );
    y += 44;
  }

  y += 16;
  context.fillStyle = "#174a5b";
  context.font = "700 32px system-ui, sans-serif";
  context.fillText(strings.exportHistoryHeading, 64, y);
  y += 44;
  context.fillStyle = "#18343d";
  context.font = "24px system-ui, sans-serif";
  for (const event of model.history) {
    context.font = "700 24px system-ui, sans-serif";
    context.fillText(event.stationName, 64, y);
    y += 32;
    context.font = "24px system-ui, sans-serif";
    context.fillText(
      strings.timestamp(formatTimestamp(event.timestamp)),
      88,
      y
    );
    y += 32;
    if (event.sectionDurationMs !== null) {
      context.fillText(
        strings.sectionTime(formatDuration(event.sectionDurationMs)),
        88,
        y
      );
      y += 32;
      context.fillText(
        strings.totalTime(formatDuration(event.totalElapsedMs)),
        88,
        y
      );
      y += 32;
    }
    y += 16;
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error(strings.exportFailed));
      }
    }, "image/png");
  });
}

function drawWrappedText(context, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(/\s+/);
  let line = "";
  let lines = 0;
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width > maxWidth && line) {
      context.fillText(line, x, y);
      y += lineHeight;
      line = word;
      lines += 1;
      if (lines >= maxLines) {
        return;
      }
    } else {
      line = next;
    }
  }
  if (line && lines < maxLines) {
    context.fillText(line, x, y);
  }
}

export function downloadResultPng(blob, {
  documentApi = globalThis.document,
  urlApi = globalThis.URL,
  setTimeoutImpl = globalThis.setTimeout,
  fileName = "schnitzeljagd-ergebnis.png"
} = {}) {
  const objectUrl = urlApi.createObjectURL(blob);
  const link = documentApi.createElement("a");
  link.href = objectUrl;
  link.download = fileName;
  documentApi.body?.append(link);
  link.click();
  link.remove();
  setTimeoutImpl(() => urlApi.revokeObjectURL(objectUrl), 1000);
}

export async function shareResultOrDownload(blob, {
  navigatorApi = globalThis.navigator,
  FileConstructor = globalThis.File,
  download = downloadResultPng
} = {}) {
  if (typeof navigatorApi?.share !== "function" || typeof FileConstructor !== "function") {
    download(blob);
    return "downloaded";
  }

  const file = new FileConstructor([blob], "schnitzeljagd-ergebnis.png", {
    type: "image/png"
  });
  let filesCanBeShared = false;
  try {
    filesCanBeShared = typeof navigatorApi.canShare === "function" &&
      navigatorApi.canShare({ files: [file] });
  } catch {
    filesCanBeShared = false;
  }
  if (!filesCanBeShared) {
    download(blob);
    return "downloaded";
  }

  try {
    await navigatorApi.share({
      files: [file],
      title: "Schnitzeljagd-Ergebnis"
    });
    return "shared";
  } catch (error) {
    if (error?.name === "AbortError") {
      return "cancelled";
    }
    throw error;
  }
}
