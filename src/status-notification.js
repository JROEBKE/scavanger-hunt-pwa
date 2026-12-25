export const STATUS_NOTIFICATION_DURATION_MS = 10_000;

export function createStatusNotification({
  element,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  durationMs = STATUS_NOTIFICATION_DURATION_MS
}) {
  let timeoutHandle = null;

  function clearTimer() {
    if (timeoutHandle !== null) {
      clearTimeoutImpl(timeoutHandle);
      timeoutHandle = null;
    }
  }

  function dismiss() {
    clearTimer();
    element.textContent = "";
    element.hidden = true;
  }

  return {
    show(message) {
      clearTimer();
      element.textContent = message;
      element.hidden = false;
      timeoutHandle = setTimeoutImpl(dismiss, durationMs);
    },
    dismiss,
    get visible() {
      return !element.hidden;
    },
    get message() {
      return element.textContent;
    }
  };
}
