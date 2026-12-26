import {
  createDefaultSaveData,
  migrateAndValidateSave,
  SaveDataV2,
} from './saveSchema';

const DB_NAME = 'salmon_drift_db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';
const MAIN_KEY = 'career_main';
const FALLBACK_LS_KEY = 'salmon_drift_career_backup_v2';

function openSaveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function writeFallbackLs(save: SaveDataV2): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(save));
    }
  } catch {
    // Ignore
  }
}

function readFallbackLs(): unknown {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FALLBACK_LS_KEY);
      return raw ? JSON.parse(raw) : null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function loadCareerSave(): Promise<{
  save: SaveDataV2;
  recovered: boolean;
}> {
  try {
    const db = await openSaveDb();
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(MAIN_KEY);
      getReq.onsuccess = () => resolve(getReq.result ?? null);
      getReq.onerror = () => reject(getReq.error);
    });
    db.close();

    if (raw !== null && raw !== undefined) {
      const res = migrateAndValidateSave(raw);
      if (res.migratedFrom !== undefined || res.recovered) {
        await saveCareerData(res.save);
      }
      return { save: res.save, recovered: res.recovered };
    }
  } catch {
    // Fall back to localStorage backup if IndexedDB is blocked
  }

  const fb = readFallbackLs();
  if (fb !== null) {
    const res = migrateAndValidateSave(fb);
    return { save: res.save, recovered: res.recovered };
  }

  const fresh = createDefaultSaveData();
  writeFallbackLs(fresh);
  return { save: fresh, recovered: false };
}

export async function saveCareerData(save: SaveDataV2): Promise<void> {
  const stamped: SaveDataV2 = {
    ...save,
    updatedAt: Date.now(),
  };
  writeFallbackLs(stamped);
  try {
    const db = await openSaveDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const putReq = store.put(stamped, MAIN_KEY);
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    });
    db.close();
  } catch {
    // Fallback localStorage already written
  }
}

export async function resetCareerData(): Promise<SaveDataV2> {
  const fresh = createDefaultSaveData();
  await saveCareerData(fresh);
  return fresh;
}
