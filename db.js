const DB_NAME = 'MasteryOS_DB';
const DB_VERSION = 1;
const STORES = ['subjects', 'chapters', 'topics', 'errors', 'sessions'];

let dbPromise = null;

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function initDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains('subjects')) {
        db.createObjectStore('subjects', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('chapters')) {
        const ch = db.createObjectStore('chapters', { keyPath: 'id' });
        ch.createIndex('by_subject', 'subjectId', { unique: false });
      }
      if (!db.objectStoreNames.contains('topics')) {
        const top = db.createObjectStore('topics', { keyPath: 'id' });
        top.createIndex('by_chapter', 'chapterId', { unique: false });
        top.createIndex('by_subject', 'subjectId', { unique: false });
      }
      if (!db.objectStoreNames.contains('errors')) {
        const err = db.createObjectStore('errors', { keyPath: 'id' });
        err.createIndex('by_topic', 'topicId', { unique: false });
      }
      if (!db.objectStoreNames.contains('sessions')) {
        const ses = db.createObjectStore('sessions', { keyPath: 'id' });
        ses.createIndex('by_topic', 'topicId', { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

export async function requestPersistence() {
  if (navigator.storage && navigator.storage.persist) {
    try {
      const granted = await navigator.storage.persist();
      return granted;
    } catch {
      return false;
    }
  }
  return false;
}

export async function getStorageInfo() {
  const persisted = (navigator.storage && navigator.storage.persisted)
    ? await navigator.storage.persisted()
    : false;
  let usageMB = '0.00';
  if (navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    usageMB = ((est.usage || 0) / (1024 * 1024)).toFixed(2);
  }
  return { persisted, usageMB };
}

function runTx(storeName, mode, operation) {
  return initDB().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = operation(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

export const getAll = (storeName) => runTx(storeName, 'readonly', (s) => s.getAll());
export const getOne = (storeName, id) => runTx(storeName, 'readonly', (s) => s.get(id));
export const putOne = (storeName, item) => runTx(storeName, 'readwrite', (s) => s.put(item));
export const deleteOne = (storeName, id) => runTx(storeName, 'readwrite', (s) => s.delete(id));

export function getByIndex(storeName, indexName, key) {
  return runTx(storeName, 'readonly', (s) => s.index(indexName).getAll(key));
}

export async function exportDatabase() {
  const data = {};
  for (const name of STORES) {
    data[name] = await getAll(name);
  }
  return {
    app: 'Mastery-OS',
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    data
  };
}

export async function importDatabase(payload) {
  if (!payload || payload.app !== 'Mastery-OS' || !payload.data) {
    throw new Error('Invalid Mastery-OS backup file.');
  }
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);

    for (const name of STORES) {
      const store = tx.objectStore(name);
      store.clear();
      const rows = Array.isArray(payload.data[name]) ? payload.data[name] : [];
      for (const row of rows) {
        store.put(row);
      }
    }
  });
      }
