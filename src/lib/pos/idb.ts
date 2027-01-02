const DB_NAME = "manzuma-pos";
const DB_VERSION = 1;
export const POS_PRODUCTS = "products";
export const POS_INVOICES = "invoices";
export const POS_HELD = "held_invoices";

type StoreName = typeof POS_PRODUCTS | typeof POS_INVOICES | typeof POS_HELD;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB غير متاح."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(POS_PRODUCTS)) {
        db.createObjectStore(POS_PRODUCTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(POS_INVOICES)) {
        db.createObjectStore(POS_INVOICES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(POS_HELD)) {
        db.createObjectStore(POS_HELD, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("تعذر فتح التخزين المحلي."));
  });
}

export async function idbPut<T>(store: StoreName, value: T): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("تعذر الحفظ المحلي."));
  });
}

export async function idbPutAll<T>(store: StoreName, values: T[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    const objectStore = tx.objectStore(store);
    for (const value of values) {
      objectStore.put(value);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("تعذر الحفظ المحلي."));
  });
}

export async function idbGetAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => resolve((request.result as T[]) ?? []);
    request.onerror = () => reject(request.error ?? new Error("تعذر القراءة المحلية."));
  });
}

export async function idbDelete(store: StoreName, id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("تعذر الحذف المحلي."));
  });
}
