/* ==========================================================================
   CONSTRUCT PRO — IndexedDB Connection, Transactions & Error Handling
   ========================================================================== */

import { DB_NAME, DB_VERSION, STORE_DEFINITIONS, STORES, DEFAULT_SETTINGS } from './schema.js';

let dbInstance = null;
let openPromise = null;

export class DatabaseError extends Error {
  constructor(message, code = 'DB_ERROR', originalError = null) {
    super(message);
    this.name = 'DatabaseError';
    this.code = code;
    this.originalError = originalError;
  }
}

function mapDomError(err) {
  if (!err) return new DatabaseError('Unknown database error');
  if (err.name === 'QuotaExceededError') {
    return new DatabaseError(
      'Device storage quota exceeded. Please create a backup and remove unneeded attachments before saving.',
      'QUOTA_EXCEEDED',
      err
    );
  }
  if (err.name === 'ConstraintError') {
    return new DatabaseError('A record with this unique identifier already exists.', 'CONSTRAINT_ERROR', err);
  }
  return new DatabaseError(err.message || 'IndexedDB operation failed.', err.name || 'DB_ERROR', err);
}

export async function openDatabase() {
  if (dbInstance) return dbInstance;
  if (openPromise) return openPromise;

  openPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      openPromise = null;
      reject(new DatabaseError('IndexedDB is not supported in this browser context.', 'UNSUPPORTED'));
      return;
    }

    let settled = false;
    let blockedNotified = false;
    const timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      openPromise = null;
      reject(
        new DatabaseError(
          blockedNotified
            ? 'Local database is blocked by another open tab. Please close duplicate tabs and reload.'
            : 'Local IndexedDB database timed out while opening. If using an embedded VS Code preview panel, open the URL directly in Chrome or Edge.',
          'DB_TIMEOUT'
        )
      );
    }, 6000);

    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      clearTimeout(timeoutId);
      openPromise = null;
      reject(mapDomError(err));
      return;
    }

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      const tx = event.target.transaction;

      for (const def of STORE_DEFINITIONS) {
        let store;
        if (!db.objectStoreNames.contains(def.name)) {
          store = db.createObjectStore(def.name, { keyPath: def.keyPath });
        } else {
          store = tx.objectStore(def.name);
        }

        for (const idx of def.indexes) {
          if (!store.indexNames.contains(idx.name)) {
            store.createIndex(idx.name, idx.keyPath, idx.options);
          }
        }
      }
    };

    request.onsuccess = async () => {
      const openedDb = request.result;
      openedDb.onversionchange = () => {
        openedDb.close();
        if (dbInstance === openedDb) {
          dbInstance = null;
          openPromise = null;
        }
      };
      openedDb.onclose = () => {
        if (dbInstance === openedDb) {
          dbInstance = null;
          openPromise = null;
        }
      };
      try {
        await ensureDefaultSettings(openedDb);
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        dbInstance = openedDb;
        resolve(dbInstance);
      } catch (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        openPromise = null;
        reject(err);
      }
    };

    request.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      openPromise = null;
      reject(mapDomError(request.error));
    };

    request.onblocked = () => {
      blockedNotified = true;
      console.warn('[CONSTRUCT PRO] IndexedDB upgrade blocked by another open tab.');
    };
  });

  return openPromise;
}

async function ensureDefaultSettings(db) {
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction([STORES.SETTINGS], 'readwrite');
    } catch (err) {
      reject(mapDomError(err));
      return;
    }
    const store = tx.objectStore(STORES.SETTINGS);

    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        if (!getReq.result) {
          store.put({ key, value });
        }
      };
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(mapDomError(tx.error));
    tx.onabort = () => reject(mapDomError(tx.error || new Error('Settings transaction aborted')));
  });
}

export async function runTx(storeNames, mode, executor) {
  const db = await openDatabase();
  const storesArr = Array.isArray(storeNames) ? storeNames : [storeNames];

  return new Promise((resolve, reject) => {
    let resultValue;
    let tx;
    try {
      tx = db.transaction(storesArr, mode);
    } catch (err) {
      reject(mapDomError(err));
      return;
    }

    tx.oncomplete = () => resolve(resultValue);
    tx.onerror = () => reject(mapDomError(tx.error));
    tx.onabort = () => reject(mapDomError(tx.error || new Error('Transaction aborted')));

    try {
      const storesMap = {};
      for (const name of storesArr) {
        storesMap[name] = tx.objectStore(name);
      }
      Promise.resolve(executor(storesMap, tx))
        .then((val) => {
          resultValue = val;
        })
        .catch((err) => {
          try { tx.abort(); } catch { /* noop */ }
          reject(err instanceof DatabaseError ? err : mapDomError(err));
        });
    } catch (err) {
      try { tx.abort(); } catch { /* noop */ }
      reject(err instanceof DatabaseError ? err : mapDomError(err));
    }
  });
}

export function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(mapDomError(request.error));
  });
}

export async function getAllRecords(storeName) {
  return runTx(storeName, 'readonly', async (stores) => {
    return reqToPromise(stores[storeName].getAll());
  });
}

export async function getRecordById(storeName, key) {
  return runTx(storeName, 'readonly', async (stores) => {
    return reqToPromise(stores[storeName].get(key));
  });
}

export async function getRecordsByIndex(storeName, indexName, value) {
  return runTx(storeName, 'readonly', async (stores) => {
    const idx = stores[storeName].index(indexName);
    return reqToPromise(idx.getAll(value));
  });
}

export async function putRecord(storeName, record) {
  return runTx(storeName, 'readwrite', async (stores) => {
    await reqToPromise(stores[storeName].put(record));
    return record;
  });
}

export async function deleteRecord(storeName, key) {
  return runTx(storeName, 'readwrite', async (stores) => {
    await reqToPromise(stores[storeName].delete(key));
    return true;
  });
}

export async function clearAllStores() {
  const allStoreNames = Object.values(STORES);
  return runTx(allStoreNames, 'readwrite', async (stores) => {
    for (const name of allStoreNames) {
      await reqToPromise(stores[name].clear());
    }
  });
}
