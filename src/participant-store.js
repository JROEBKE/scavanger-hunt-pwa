const DATABASE_NAME = "schnitzeljagd-participant";
const DATABASE_VERSION = 1;
const STORE_NAME = "race-sessions";
const SESSION_KEY = "active";

function openDatabase(indexedDBApi = globalThis.indexedDB) {
  if (!indexedDBApi) {
    return Promise.reject(new Error("IndexedDB ist in diesem Browser nicht verfügbar."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDBApi.open(DATABASE_NAME, DATABASE_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      settled = true;
      reject(request.error || new Error("Die lokale Datenbank konnte nicht geöffnet werden."));
    };
    request.onblocked = () => {
      if (!settled) {
        settled = true;
        reject(new Error("Die lokale Datenbank wird noch von einem anderen Fenster verwendet."));
      }
    };
  });
}

function runTransaction(database, mode, perform) {
  return new Promise((resolve, reject) => {
    let transaction;
    let result;
    let settled = false;
    const finish = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      database.close();
      if (error) {
        reject(error);
      } else {
        resolve(result);
      }
    };

    try {
      transaction = database.transaction(STORE_NAME, mode);
      transaction.oncomplete = () => finish();
      transaction.onerror = () => finish(
        transaction.error || new Error("Der lokale Speichervorgang ist fehlgeschlagen.")
      );
      transaction.onabort = () => finish(
        transaction.error || new Error("Der lokale Speichervorgang wurde unterbrochen.")
      );
      perform(transaction.objectStore(STORE_NAME), (value) => {
        result = value;
      }, finish);
    } catch (error) {
      finish(error);
    }
  });
}

export async function loadParticipantSession(indexedDBApi = globalThis.indexedDB) {
  const database = await openDatabase(indexedDBApi);
  return runTransaction(database, "readonly", (store, setResult, fail) => {
    const request = store.get(SESSION_KEY);
    request.onsuccess = () => setResult(request.result ?? null);
    request.onerror = () => fail(
      request.error || new Error("Die lokale Sitzung konnte nicht gelesen werden.")
    );
  });
}

export async function saveParticipantSession(
  session,
  indexedDBApi = globalThis.indexedDB
) {
  const database = await openDatabase(indexedDBApi);
  return runTransaction(database, "readwrite", (store) => {
    store.put(session, SESSION_KEY);
  });
}

export async function resetParticipantSession(indexedDBApi = globalThis.indexedDB) {
  const database = await openDatabase(indexedDBApi);
  return runTransaction(database, "readwrite", (store) => {
    store.delete(SESSION_KEY);
  });
}
