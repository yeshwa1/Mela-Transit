import type { RouteResult } from './types';

const DB_NAME = 'mela-transit';
const STORE_NAME = 'routes';
const DB_VERSION = 1;

export interface CachedRoute {
  key: string;
  result: RouteResult;
  savedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open IndexedDB'));
  });
}

export function routeCacheKey(
  start: string,
  end: string,
  lang: string,
): string {
  return `${start}|${end}|${lang}`;
}

export async function saveCachedRoute(
  key: string,
  result: RouteResult,
): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put({
        key,
        result,
        savedAt: Date.now(),
      } satisfies CachedRoute);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Cache write failed'));
    });
    db.close();
  } catch {
    // Offline caching is best-effort; never break the main flow.
  }
}

export async function loadCachedRoute(key: string): Promise<CachedRoute | null> {
  try {
    const db = await openDatabase();
    const value = await new Promise<CachedRoute | null>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve((request.result as CachedRoute | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('Cache read failed'));
    });
    db.close();
    return value;
  } catch {
    return null;
  }
}

export async function clearCachedRoutes(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).clear();
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('Cache clear failed'));
    });
    db.close();
  } catch {
    // Ignore.
  }
}
