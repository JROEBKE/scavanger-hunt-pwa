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
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Die lokale Datenbank konnte nicht geöffnet werden."));
  });
}

export async function loadParticipantSession(indexedDBApi = globalThis.indexedDB) {
  const database = await openDatabase(indexedDBApi);
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(SESSION_KEY);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error || new Error("Die lokale Sitzung konnte nicht gelesen werden."));
  });
}

export async function saveParticipantSession(
  session,
  indexedDBApi = globalThis.indexedDB
) {
  const database = await openDatabase(indexedDBApi);
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(session, SESSION_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Die lokale Sitzung konnte nicht gespeichert werden."));
    transaction.onabort = () => reject(new Error("Das lokale Speichern wurde unterbrochen."));
  });
}

export async function resetParticipantSession(indexedDBApi = globalThis.indexedDB) {
  const database = await openDatabase(indexedDBApi);
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(SESSION_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error("Die lokale Sitzung konnte nicht gelöscht werden."));
  });
}
