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
const QUARANTINE_PREFIX = 'salmon_drift_quarantine_';

let warnedStorageError = false;
let consecutiveWriteFailures = 0;
let requestedPersist = false;
let storageFailureCallback: ((msg: string) => void) | null = null;

export function onStorageFailure(cb: ((msg: string) => void) | null): void {
  storageFailureCallback = cb;
}

function logStorageOnce(err: unknown): void {
  if (warnedStorageError) return;
  warnedStorageError = true;
  console.warn('[storage] Save operation failed:', err);
}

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

function quarantineUnknownRaw(raw: unknown): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const key = `${QUARANTINE_PREFIX}${Date.now()}`;
      window.localStorage.setItem(key, JSON.stringify(raw));
    }
  } catch (err) {
    logStorageOnce(err);
  }
}

function writeFallbackLs(save: SaveDataV2): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(save));
      return true;
    }
  } catch (err) {
    logStorageOnce(err);
  }
  return false;
}

function readFallbackLs(): unknown {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FALLBACK_LS_KEY);
      return raw ? JSON.parse(raw) : null;
    }
  } catch (err) {
    logStorageOnce(err);
    return null;
  }
  return null;
}

function extractUpdatedAt(raw: unknown): number {
  if (typeof raw === 'object' && raw !== null) {
    const val = (raw as { updatedAt?: unknown }).updatedAt;
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (typeof val === 'string') {
      const parsed = Date.parse(val);
      return Number.isFinite(parsed) ? parsed : 0;
    }
  }
  return 0;
}

export function pickNewerSaveRaw(idbRaw: unknown, lsRaw: unknown): unknown {
  if (idbRaw === null || idbRaw === undefined) return lsRaw;
  if (lsRaw === null || lsRaw === undefined) return idbRaw;
  return extractUpdatedAt(lsRaw) > extractUpdatedAt(idbRaw) ? lsRaw : idbRaw;
}

async function requestPersistentStorage(): Promise<void> {
  if (requestedPersist) return;
  requestedPersist = true;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      await navigator.storage.persist();
    }
  } catch {
    // Non-fatal
  }
}

export async function loadCareerSave(): Promise<{
  save: SaveDataV2;
  recovered: boolean;
}> {
  let idbRaw: unknown = null;
  try {
    const db = await openSaveDb();
    try {
      idbRaw = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const getReq = store.get(MAIN_KEY);
        getReq.onsuccess = () => resolve(getReq.result ?? null);
        getReq.onerror = () => reject(getReq.error);
      });
    } finally {
      db.close();
    }
  } catch (err) {
    logStorageOnce(err);
  }

  const lsRaw = readFallbackLs();
  const chosen = pickNewerSaveRaw(idbRaw, lsRaw);

  if (chosen !== null && chosen !== undefined) {
    const res = migrateAndValidateSave(chosen);
    if (res.recovered) {
      quarantineUnknownRaw(chosen);
    }
    if (res.migratedFrom !== undefined || res.recovered) {
      await saveCareerData(res.save);
    }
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
  const lsOk = writeFallbackLs(stamped);
  let idbOk = false;

  try {
    const db = await openSaveDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const putReq = store.put(stamped, MAIN_KEY);
        putReq.onsuccess = () => resolve();
        putReq.onerror = () => reject(putReq.error);
      });
      idbOk = true;
    } finally {
      db.close();
    }
  } catch (err) {
    logStorageOnce(err);
  }

  if (idbOk || lsOk) {
    consecutiveWriteFailures = 0;
    void requestPersistentStorage();
  } else {
    consecutiveWriteFailures += 1;
    if (consecutiveWriteFailures >= 2) {
      storageFailureCallback?.('Progress could not be saved.');
    }
  }
}

export async function resetCareerData(): Promise<SaveDataV2> {
  const fresh = createDefaultSaveData();
  await saveCareerData(fresh);
  return fresh;
}
