import { useCallback, useEffect, useState } from 'react';
import type { Garment } from './types';

/** Settings live in localStorage; garments hold pictures, so they go to IndexedDB. Nothing leaves the device. */
const PREFIX = 'honglongshoot:';
const DATABASE = 'honglongshoot';
const STORE = 'garments';

/** crypto.randomUUID is missing when a phone opens the dev server over plain http. */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function useSaved<T>(key: string, initial: T): [T, (next: T | ((current: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Private windows can refuse storage; the app still works until the tab closes.
    }
  }, [key, value]);
  return [value, setValue];
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('database unavailable'));
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? new Error('storage failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('storage failed'));
    });
  } finally {
    database.close();
  }
}

export interface Closet {
  mine: Garment[];
  /** Set when the browser refused to keep a garment. */
  problem: boolean;
  save: (garment: Garment) => void;
  remove: (id: string) => void;
}

export function useCloset(): Closet {
  const [mine, setMine] = useState<Garment[]>([]);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    run('readonly', (store) => store.getAll() as IDBRequest<Garment[]>)
      .then(setMine)
      .catch(() => setProblem(true));
  }, []);

  const save = useCallback((garment: Garment) => {
    setMine((current) =>
      current.some((item) => item.id === garment.id)
        ? current.map((item) => (item.id === garment.id ? garment : item))
        : [...current, garment],
    );
    run('readwrite', (store) => store.put(garment))
      .then(() => setProblem(false))
      .catch(() => setProblem(true));
  }, []);

  const remove = useCallback((id: string) => {
    setMine((current) => current.filter((item) => item.id !== id));
    run('readwrite', (store) => store.delete(id) as IDBRequest<undefined>).catch(() => setProblem(true));
  }, []);

  return { mine, problem, save, remove };
}

/** Deletes everything this site has stored on the device. */
export async function eraseAll(): Promise<void> {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => localStorage.removeItem(key));
  await run('readwrite', (store) => store.clear() as IDBRequest<undefined>);
}
