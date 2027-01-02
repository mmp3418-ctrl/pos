import { noteCacheRead } from "@/lib/sync/cache-hits";

const DB_NAME = "manzuma-pos";
const DB_VERSION = 6;
export const POS_PRODUCTS = "products";
export const POS_INVOICES = "invoices";
export const POS_HELD = "held_invoices";
export const STOCK_APPLIED = "stock_applied";
export const POS_RETURNS = "returns";
export const POS_EXPENSES = "expenses";
export const POS_OUTBOX = "outbox";

type StoreName =
  | typeof POS_PRODUCTS
  | typeof POS_INVOICES
  | typeof POS_HELD
  | typeof STOCK_APPLIED
  | typeof POS_RETURNS
  | typeof POS_EXPENSES
  | typeof POS_OUTBOX;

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
      if (!db.objectStoreNames.contains(STOCK_APPLIED)) {
        db.createObjectStore(STOCK_APPLIED, { keyPath: "idempotency_key" });
      }
      if (!db.objectStoreNames.contains(POS_RETURNS)) {
        db.createObjectStore(POS_RETURNS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(POS_EXPENSES)) {
        db.createObjectStore(POS_EXPENSES, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(POS_OUTBOX)) {
        db.createObjectStore(POS_OUTBOX, { keyPath: "op_key" });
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

export async function idbGet<T>(store: StoreName, id: string): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).get(id);
    request.onsuccess = () => {
      const value = request.result as T | undefined;
      noteCacheRead(store, value === undefined ? 0 : 1);
      resolve(value);
    };
    request.onerror = () => reject(request.error ?? new Error("تعذر القراءة المحلية."));
  });
}

export async function idbGetAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly");
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => {
      const rows = (request.result as T[]) ?? [];
      noteCacheRead(store, rows.length);
      resolve(rows);
    };
    request.onerror = () => reject(request.error ?? new Error("تعذر القراءة المحلية."));
  });
}

export async function idbClearStores(stores: StoreName[]): Promise<void> {
  if (stores.length === 0) {
    return;
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    for (const store of stores) {
      tx.objectStore(store).clear();
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("تعذر مسح التخزين المحلي."));
  });
}

export async function idbDeleteMissing(store: StoreName, keepIds: ReadonlySet<string>): Promise<void> {
  const rows = await idbGetAll<{ id?: string; idempotency_key?: string; op_key?: string }>(store);
  for (const row of rows) {
    const key = row.id || row.idempotency_key || row.op_key;
    if (key && !keepIds.has(key)) {
      await idbDelete(store, key);
    }
  }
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

export async function persistStockDeduction<T>(idempotencyKey: string, products: T[]): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([POS_PRODUCTS, STOCK_APPLIED], "readwrite");
    const appliedStore = tx.objectStore(STOCK_APPLIED);
    const lookup = appliedStore.get(idempotencyKey);
    let wrote = false;
    lookup.onsuccess = () => {
      if (lookup.result) {
        return;
      }
      wrote = true;
      appliedStore.put({ idempotency_key: idempotencyKey, applied_at: new Date().toISOString() });
      const productStore = tx.objectStore(POS_PRODUCTS);
      for (const product of products) {
        productStore.put(product);
      }
    };
    lookup.onerror = () => reject(lookup.error ?? new Error("تعذر التحقق من خصم المخزون."));
    tx.oncomplete = () => resolve(wrote);
    tx.onerror = () => reject(tx.error ?? new Error("تعذر حفظ خصم المخزون."));
  });
}
