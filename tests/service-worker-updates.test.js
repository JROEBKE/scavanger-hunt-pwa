import test from "node:test";
import assert from "node:assert/strict";

import { registerServiceWorkerUpdates } from "../src/service-worker-updates.js";
import { strings } from "../src/ui/strings.js";

function createEventTarget(target = {}) {
  const listeners = new Map();
  target.addEventListener = (name, listener) => {
    const registered = listeners.get(name) ?? [];
    registered.push(listener);
    listeners.set(name, registered);
  };
  target.dispatch = async (name, event = {}) => {
    for (const listener of listeners.get(name) ?? []) {
      await listener(event);
    }
  };
  return target;
}

test("service worker update waits for the user and reloads only after activation", async () => {
  const messages = [];
  let reloadCount = 0;
  const waitingWorker = { postMessage: (message) => messages.push(message) };
  const registration = createEventTarget({
    waiting: waitingWorker,
    installing: null,
    async update() {}
  });
  const serviceWorkerContainer = createEventTarget({
    controller: {},
    async register(script, options) {
      assert.equal(script, "./sw.js");
      assert.deepEqual(options, { updateViaCache: "none" });
      return registration;
    }
  });
  const windowApi = createEventTarget({
    location: { reload: () => { reloadCount += 1; } }
  });
  const notice = { hidden: true };
  const message = { textContent: "" };
  const button = createEventTarget({ disabled: false });
  button.click = async () => button.dispatch("click");

  registerServiceWorkerUpdates({
    serviceWorkerContainer,
    windowApi,
    noticeElement: notice,
    messageElement: message,
    updateButton: button
  });

  await windowApi.dispatch("load");
  assert.equal(notice.hidden, false);
  assert.equal(message.textContent, strings.updateAvailable);
  assert.deepEqual(messages, []);
  assert.equal(reloadCount, 0);

  await button.click();
  assert.deepEqual(messages, [{ type: "ACTIVATE_UPDATE" }]);
  assert.equal(button.disabled, true);
  await serviceWorkerContainer.dispatch("controllerchange");
  await serviceWorkerContainer.dispatch("controllerchange");
  assert.equal(reloadCount, 1);
});

test("first service worker installation does not present an update prompt or force a reload", async () => {
  let reloadCount = 0;
  const registration = createEventTarget({
    waiting: null,
    installing: null,
    async update() {}
  });
  const serviceWorkerContainer = createEventTarget({
    controller: null,
    async register() {
      return registration;
    }
  });
  const windowApi = createEventTarget({
    location: { reload: () => { reloadCount += 1; } }
  });
  const notice = { hidden: true };
  const button = createEventTarget({ disabled: false });

  registerServiceWorkerUpdates({
    serviceWorkerContainer,
    windowApi,
    noticeElement: notice,
    messageElement: { textContent: "" },
    updateButton: button
  });
  await windowApi.dispatch("load");
  await serviceWorkerContainer.dispatch("controllerchange");

  assert.equal(notice.hidden, true);
  assert.equal(reloadCount, 0);
});

test("service worker registers when the page load event already fired", async () => {
  let registerCount = 0;
  const registration = createEventTarget({
    waiting: null,
    installing: null,
    async update() {}
  });
  const serviceWorkerContainer = createEventTarget({
    controller: null,
    async register() {
      registerCount += 1;
      return registration;
    }
  });
  const windowApi = createEventTarget({
    document: { readyState: "complete" },
    location: { reload() {} }
  });

  registerServiceWorkerUpdates({
    serviceWorkerContainer,
    windowApi,
    noticeElement: { hidden: true },
    messageElement: { textContent: "" },
    updateButton: createEventTarget({ disabled: false })
  });
  await Promise.resolve();
  await windowApi.dispatch("load");

  assert.equal(registerCount, 1);
});
