import { strings } from "./ui/strings.js";

export function registerServiceWorkerUpdates({
  serviceWorkerContainer = globalThis.navigator?.serviceWorker,
  windowApi = globalThis.window,
  noticeElement,
  messageElement,
  updateButton,
  onError = () => {}
}) {
  if (!serviceWorkerContainer) {
    return;
  }

  const previouslyControlled = Boolean(serviceWorkerContainer.controller);
  let registration = null;
  let updateWasRequested = false;
  let reloadStarted = false;

  serviceWorkerContainer.addEventListener("controllerchange", () => {
    if (previouslyControlled && updateWasRequested && !reloadStarted) {
      reloadStarted = true;
      windowApi.location.reload();
    }
  });

  function showUpdateAction() {
    messageElement.textContent = strings.updateAvailable;
    noticeElement.hidden = false;
    updateButton.disabled = false;
  }

  updateButton.addEventListener("click", () => {
    const waitingWorker = registration?.waiting;
    if (!waitingWorker) {
      noticeElement.hidden = true;
      return;
    }
    updateWasRequested = true;
    updateButton.disabled = true;
    messageElement.textContent = strings.updateStarting;
    waitingWorker.postMessage({ type: "ACTIVATE_UPDATE" });
  });

  windowApi.addEventListener("online", () => {
    registration?.update().catch(() => {
      if (globalThis.navigator?.onLine !== false) {
        onError(strings.updateCheckError);
      }
    });
  });

  const registerWorker = () => {
    serviceWorkerContainer.register("./sw.js", { updateViaCache: "none" })
      .then((result) => {
        registration = result;
        if (registration.waiting && serviceWorkerContainer.controller) {
          showUpdateAction();
        }
        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          installing?.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              registration.waiting &&
              serviceWorkerContainer.controller
            ) {
              showUpdateAction();
            }
          });
        });
        return registration.update().catch(() => {
          if (globalThis.navigator?.onLine !== false) {
            onError(strings.updateCheckError);
          }
        });
      })
      .catch(() => {
        onError(strings.offlineInstallError);
      });
  };

  if (windowApi.document?.readyState === "complete") {
    registerWorker();
  } else {
    windowApi.addEventListener("load", registerWorker, { once: true });
  }
}
