import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { createCameraScanner } from "../src/camera-scanner.js";
import {
  createParticipantViewModel,
  formatDuration,
  formatTimestamp
} from "../src/participant-view.js";
import {
  createResultPngBlob,
  downloadResultPng,
  shareResultOrDownload
} from "../src/result-export.js";
import { getStationProgress } from "../src/race-state.js";
import { createStatusNotification } from "../src/status-notification.js";
import { getSuccessfulEventMessage } from "../src/participant-notifications.js";
import { strings } from "../src/ui/strings.js";

function createSession(status = "running") {
  const configuration = {
    raceId: "r_test-pwa",
    name: "Altstadt-Rallye",
    maxDurationMinutes: 1,
    stations: [
      { id: "start", kind: "start", number: 0, name: "Start", description: "" },
      { id: "one", kind: "station", number: 1, name: "Station 1", description: "Erste Beschreibung." },
      { id: "two", kind: "station", number: 2, name: "Station 2", description: "Zweite Beschreibung." },
      { id: "finish", kind: "finish", number: 3, name: "Ziel", description: "Ende." }
    ]
  };
  return {
    raceId: configuration.raceId,
    configuration,
    startTimestamp: 1000,
    completedStations: status === "completed" ? ["one", "two", "finish"] : ["one"],
    scans: status === "completed"
      ? [
        { stationId: "one", kind: "station", timestamp: 21000 },
        { stationId: "two", kind: "station", timestamp: 41000 },
        { stationId: "finish", kind: "finish", timestamp: 81000 }
      ]
      : [{ stationId: "one", kind: "station", timestamp: 21000 }],
    sections: [],
    status,
    finishTimestamp: status === "completed" ? 81000 : null,
    totalElapsedMs: status === "completed" ? 80000 : null,
    maximumDurationExceeded: status === "completed"
  };
}

function fakeVideo() {
  return {
    srcObject: null,
    videoWidth: 640,
    videoHeight: 480,
    async play() {},
    pause() {
      this.paused = true;
    }
  };
}

function fakeStream() {
  const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  return {
    tracks,
    stream: { getTracks: () => tracks }
  };
}

test("success messages are emitted only for changed and completed race events", () => {
  const changedResult = { changed: true, session: { status: "running" } };
  assert.equal(getSuccessfulEventMessage({
    result: changedResult,
    station: { kind: "start" },
    previousIntermediateCount: 0
  }), "Die Jagd beginnt!");
  assert.equal(getSuccessfulEventMessage({
    result: changedResult,
    station: { kind: "station", number: 1 },
    previousIntermediateCount: 0
  }), "Station 1 geschafft!");
  assert.equal(getSuccessfulEventMessage({
    result: changedResult,
    station: { kind: "station", number: 4 },
    previousIntermediateCount: 3
  }), "Station 4 gescannt. Weiter so!");
  assert.equal(getSuccessfulEventMessage({
    result: { changed: true, session: { status: "completed" } },
    station: { kind: "finish" },
    previousIntermediateCount: 2
  }), "Ziel erreicht!");
  assert.equal(getSuccessfulEventMessage({
    result: changedResult,
    station: { kind: "finish" },
    previousIntermediateCount: 2
  }), null);
  assert.equal(getSuccessfulEventMessage({
    result: { changed: false, session: { status: "running" } },
    station: { kind: "station", number: 1 },
    previousIntermediateCount: 0
  }), null);
});

test("status notification replaces prior content and dismisses after ten seconds", () => {
  const tasks = new Map();
  let nextId = 0;
  let now = 0;
  const element = { textContent: "", hidden: true };
  const notification = createStatusNotification({
    element,
    setTimeoutImpl(callback, delay) {
      const id = ++nextId;
      tasks.set(id, { callback, at: now + delay });
      return id;
    },
    clearTimeoutImpl(id) {
      tasks.delete(id);
    }
  });
  const advance = (duration) => {
    now += duration;
    for (const [id, task] of tasks) {
      if (task.at <= now) {
        tasks.delete(id);
        task.callback();
      }
    }
  };

  notification.show(strings.startSuccess);
  advance(9000);
  notification.show(strings.firstStationSuccess(1));
  assert.equal(notification.message, "Station 1 geschafft!");
  advance(9999);
  assert.equal(notification.visible, true);
  advance(1);
  assert.equal(notification.visible, false);
  assert.equal(element.textContent, "");
  assert.equal(tasks.size, 0);
});

test("participant markup keeps histories collapsed and legal links in its footer", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(html, /<details id="scan-history-details"/);
  assert.match(html, /<details id="completed-history-details"/);
  assert.doesNotMatch(html, /<details[^>]*\sopen(?:\s|>)/);
  assert.match(html, /<footer class="site-footer">[\s\S]*href="\.\/privacy\.html">Datenschutz/);
  assert.match(html, /<footer class="site-footer">[\s\S]*href="\.\/imprint\.html">Impressum/);
  assert.doesNotMatch(html, /href="\.\/admin\.html"/);
  assert.equal((html.match(/id="reset-running"/g) ?? []).length, 1);
  assert.equal((html.match(/id="notification"/g) ?? []).length, 1);
  assert.match(html, /id="notification"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.doesNotMatch(html, /Schnitzeljagd abgeschlossen!/);
  const restorationLogic = app.slice(app.indexOf("async function initializeParticipant()"));
  assert.doesNotMatch(restorationLogic, /getSuccessfulEventMessage/);
});

test("view model selects not-started, running, and completed views", () => {
  assert.equal(createParticipantViewModel(null).view, "not-started");
  assert.equal(createParticipantViewModel({
    ...createSession(),
    status: "not_started"
  }).view, "not-started");
  assert.equal(createParticipantViewModel(createSession()).view, "running");
  assert.equal(createParticipantViewModel(createSession("completed")).view, "completed");
});

test("station overview and counters omit START and include FINISH", () => {
  const session = createSession();
  const model = createParticipantViewModel(session, 31000);

  assert.deepEqual(model.progress, { completed: 1, total: 3 });
  assert.deepEqual(model.stations.map(({ id }) => id), ["one", "two", "finish"]);
  assert.equal(model.stations[0].completed, true);
  assert.equal(model.stations[1].completed, false);
  assert.equal(model.stations[2].kind, "finish");
  assert.equal(model.stations[2].number, 3);
  assert.deepEqual(getStationProgress(
    session.configuration,
    session.completedStations
  ), { completed: 1, total: 3 });
});

test("scan history adds START separately and calculates section and total times", () => {
  const session = createSession();
  session.scans.push({ stationId: "two", kind: "station", timestamp: 41000 });
  const model = createParticipantViewModel(session, 50000);

  assert.deepEqual(model.history.map((event) => event.stationName), [
    "Start",
    "Station 1",
    "Station 2"
  ]);
  assert.equal(model.history[0].sectionDurationMs, null);
  assert.equal(model.history[1].sectionDurationMs, 20000);
  assert.equal(model.history[1].totalElapsedMs, 20000);
  assert.equal(model.history[2].sectionDurationMs, 20000);
  assert.equal(model.history[2].totalElapsedMs, 40000);
  assert.equal(formatDuration(81000), "00:01:21");
  assert.match(formatTimestamp(1000), /\d{2}:\d{2}:\d{2}/);
});

test("time limit warning and completed duration use persisted final state", () => {
  const running = createParticipantViewModel(createSession(), 62001);
  assert.equal(running.timeLimit.exceeded, true);
  assert.equal(running.timeLimit.remainingMs, 0);

  const completed = createParticipantViewModel(createSession("completed"), 500000);
  assert.equal(completed.elapsedMs, 80000);
  assert.equal(completed.timeLimit.exceeded, true);
  assert.deepEqual(completed.progress, { completed: 3, total: 3 });
});

test("scanner prefers the rear camera and stops tracks after a successful scan", async () => {
  const { tracks, stream } = fakeStream();
  const video = fakeVideo();
  const frames = [];
  let constraints;
  const scanner = createCameraScanner({
    videoElement: video,
    mediaDevices: {
      async getUserMedia(value) {
        constraints = value;
        return stream;
      }
    },
    barcodeDetectorConstructor: class {
      async detect() {
        return [{ rawValue: "https://example.org/?v=1&race=r_test&station=one#secret=hidden" }];
      }
    },
    documentApi: { createElement: () => ({ getContext: () => null }) },
    requestAnimationFrameImpl(callback) {
      frames.push(callback);
      return frames.length;
    },
    cancelAnimationFrameImpl() {},
    onPayload: async () => true
  });

  await scanner.start();
  assert.equal(constraints.video.facingMode.ideal, "environment");
  assert.equal(scanner.active, true);
  await frames.shift()(1000);
  assert.equal(scanner.active, false);
  assert.equal(tracks[0].stopped, true);
  assert.equal(video.srcObject, null);
});

test("scanner falls back to local jsQR decoding and closes on cancellation", async () => {
  const { tracks, stream } = fakeStream();
  const video = fakeVideo();
  const frames = [];
  let scannedPayload = null;
  const scanner = createCameraScanner({
    videoElement: video,
    mediaDevices: { getUserMedia: async () => stream },
    barcodeDetectorConstructor: undefined,
    qrDecoder: () => ({ data: "https://example.org/?v=1&race=r_test&station=one#secret=hidden" }),
    documentApi: {
      createElement: () => ({
        getContext: () => ({
          drawImage() {},
          getImageData: () => ({ data: new Uint8ClampedArray(4) })
        })
      })
    },
    requestAnimationFrameImpl(callback) {
      frames.push(callback);
      return frames.length;
    },
    cancelAnimationFrameImpl() {},
    onPayload: async (payload) => {
      scannedPayload = payload;
      return false;
    }
  });

  await scanner.start();
  await frames.shift()(1000);
  assert.match(scannedPayload, /secret=hidden/);
  assert.equal(scanner.active, true);
  await scanner.close();
  assert.equal(tracks[0].stopped, true);
  assert.equal(video.srcObject, null);
});

test("scanner reports permission denial without leaving the scanner active", async () => {
  const scanner = createCameraScanner({
    videoElement: fakeVideo(),
    mediaDevices: {
      getUserMedia: async () => {
        const error = new Error("blocked");
        error.name = "NotAllowedError";
        throw error;
      }
    },
    requestAnimationFrameImpl: () => 1,
    cancelAnimationFrameImpl() {}
  });

  await assert.rejects(
    scanner.start(),
    (error) => error.code === "camera-permission-denied"
  );
  assert.equal(scanner.active, false);
});

test("PNG export generates a readable local image with result and scan data", async () => {
  const drawnText = [];
  const context = {
    fillRect() {},
    fillText(text) {
      drawnText.push(text);
    },
    measureText(text) {
      return { width: text.length * 10 };
    }
  };
  const documentApi = {
    createElement() {
      return {
        getContext: () => context,
        toBlob(callback, type) {
          assert.equal(type, "image/png");
          callback(new Blob(["png"], { type }));
        }
      };
    }
  };

  const blob = await createResultPngBlob(createSession("completed"), documentApi);
  assert.equal(blob.type, "image/png");
  assert.ok(drawnText.includes("Schnitzeljagd abgeschlossen!"));
  assert.ok(drawnText.includes("Stationen: 3/3 abgeschlossen"));
  assert.ok(drawnText.includes("Station 1"));
  assert.ok(drawnText.includes("Start"));
});

test("PNG export remains within safe canvas dimensions for 20 intermediate stations", async () => {
  const stations = [
    { id: "start", kind: "start", number: 0, name: "Start", description: "" }
  ];
  const completedStations = [];
  const scans = [];
  for (let number = 1; number <= 20; number += 1) {
    const station = {
      id: `station-${number}`,
      kind: "station",
      number,
      name: `Station ${number}`,
      description: ""
    };
    stations.push(station);
    completedStations.push(station.id);
    scans.push({
      stationId: station.id,
      kind: "station",
      timestamp: 1000 + number * 1000
    });
  }
  stations.push({
    id: "finish",
    kind: "finish",
    number: 21,
    name: "Ziel",
    description: ""
  });
  completedStations.push("finish");
  scans.push({ stationId: "finish", kind: "finish", timestamp: 22000 });
  const session = {
    ...createSession("completed"),
    configuration: {
      raceId: "r_large-result",
      name: "Rallye mit zwanzig Stationen",
      maxDurationMinutes: null,
      stations
    },
    raceId: "r_large-result",
    completedStations,
    scans,
    startTimestamp: 1000,
    finishTimestamp: 22000,
    totalElapsedMs: 21000,
    maximumDurationExceeded: false
  };
  let canvas;
  let largestDrawY = 0;
  const context = {
    fillRect() {},
    fillText(_text, _x, y) {
      largestDrawY = Math.max(largestDrawY, y);
    },
    measureText(text) {
      return { width: text.length * 10 };
    }
  };
  await createResultPngBlob(session, {
    createElement() {
      canvas = {
        getContext: () => context,
        toBlob(callback) {
          callback(new Blob(["png"], { type: "image/png" }));
        }
      };
      return canvas;
    }
  });

  assert.ok(canvas.height <= 16000);
  assert.ok(largestDrawY < canvas.height);
});

test("PNG download creates a local object URL, clicks the link, and revokes it", () => {
  const blob = new Blob(["png"], { type: "image/png" });
  const calls = [];
  const link = {
    click() {
      calls.push("click");
    },
    remove() {
      calls.push("remove");
    }
  };
  downloadResultPng(blob, {
    documentApi: {
      body: { append: (element) => calls.push(element) },
      createElement: () => link
    },
    urlApi: {
      createObjectURL(value) {
        assert.equal(value, blob);
        calls.push("create");
        return "blob:test";
      },
      revokeObjectURL(value) {
        assert.equal(value, "blob:test");
        calls.push("revoke");
      }
    },
    setTimeoutImpl(callback, delay) {
      assert.equal(delay, 1000);
      callback();
    }
  });
  assert.equal(link.download, "schnitzeljagd-ergebnis.png");
  assert.deepEqual(calls.map((value) => typeof value === "string" ? value : "append"), [
    "create",
    "append",
    "click",
    "remove",
    "revoke"
  ]);
});

test("sharing falls back to download when unavailable and handles cancellation", async () => {
  const blob = new Blob(["png"], { type: "image/png" });
  let downloadCount = 0;
  const download = () => {
    downloadCount += 1;
  };

  assert.equal(await shareResultOrDownload(blob, {
    navigatorApi: {},
    FileConstructor: undefined,
    download
  }), "downloaded");
  assert.equal(downloadCount, 1);

  assert.equal(await shareResultOrDownload(blob, {
    navigatorApi: {
      share: async () => {}
    },
    FileConstructor: class {
      constructor() {}
    },
    download
  }), "downloaded");
  assert.equal(downloadCount, 2);

  assert.equal(await shareResultOrDownload(blob, {
    navigatorApi: {
      canShare: () => true,
      share: async () => {
        const error = new Error("cancelled");
        error.name = "AbortError";
        throw error;
      }
    },
    FileConstructor: class {
      constructor() {}
    },
    download
  }), "cancelled");
  assert.equal(downloadCount, 2);
});
