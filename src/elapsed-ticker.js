import { calculateElapsed } from "./race-state.js";

export function createElapsedTicker({
  onTick,
  now = () => Date.now(),
  setIntervalImpl = globalThis.setInterval,
  clearIntervalImpl = globalThis.clearInterval,
  intervalMs = 1000
}) {
  let intervalHandle = null;
  let startTimestamp = null;

  function update() {
    if (startTimestamp !== null) {
      onTick(calculateElapsed(startTimestamp, now()));
    }
  }

  return {
    start(timestamp) {
      if (intervalHandle !== null || !Number.isFinite(timestamp)) {
        return false;
      }

      startTimestamp = timestamp;
      update();
      intervalHandle = setIntervalImpl(update, intervalMs);
      return true;
    },
    stop() {
      if (intervalHandle === null) {
        return false;
      }

      clearIntervalImpl(intervalHandle);
      intervalHandle = null;
      startTimestamp = null;
      return true;
    },
    get running() {
      return intervalHandle !== null;
    }
  };
}

export function syncElapsedTicker(ticker, session) {
  if (session?.status === "running") {
    ticker.start(session.startTimestamp);
    return;
  }
  ticker.stop();
}
