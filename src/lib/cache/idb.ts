const DB_NAME = "manzuma-offline";
const DB_VERSION = 1;
const STORE = "kv";

function canUseIdb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("تعذر فتح التخزين المحلي."));
  });
}

export async function idbGet<T>(key: string): Promise<T | null> {
  if (!canUseIdb()) {
    return null;
  }

  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(key);
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

export async function idbSet(key: string, value: unknown): Promise<boolean> {
  if (!canUseIdb()) {
    return false;
  }

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(STORE).put(value, key);
    });
    return true;
  } catch {
    return false;
  }
}

export const IDB_KEYS = {
  pos: "module.pos",
  products: "module.products",
  settings: "module.settings",
  heldCarts: "pos.held-carts",
  offlineSales: "pos.offline-sales",
  lastReceipt: "pos.last-receipt",
  shell: "shell",
} as const;
