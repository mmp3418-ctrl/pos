const DB_NAME = "manzuma-offline";
const DB_VERSION = 2;

export const OFFLINE_STORES = {
  kv: "kv",
  products: "products",
  storeSettings: "store_settings",
  profiles: "profiles",
  heldCarts: "held_carts",
  offlineSalesQueue: "offline_sales_queue",
} as const;

export type OfflineProductRecord = {
  id: string;
  name: string;
  barcode: string | null;
  price: number;
  wholesale_price: number;
  stock_qty: number;
  category_id?: string | null;
  is_active?: boolean;
};

export type OfflineHeldCartRecord = {
  id: string;
  held_at: string;
  payload: unknown;
};

export type OfflineSaleQueueRecord = {
  id: string;
  idempotency_key: string;
  queued_at: string;
  status: string;
  payload: unknown;
};

function canUseIdb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function ensureStore(
  db: IDBDatabase,
  name: string,
  options?: IDBObjectStoreParameters,
): void {
  if (!db.objectStoreNames.contains(name)) {
    db.createObjectStore(name, options);
  }
}

export function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      ensureStore(db, OFFLINE_STORES.kv);
      ensureStore(db, OFFLINE_STORES.products, { keyPath: "id" });
      ensureStore(db, OFFLINE_STORES.storeSettings, { keyPath: "id" });
      ensureStore(db, OFFLINE_STORES.profiles, { keyPath: "id" });
      ensureStore(db, OFFLINE_STORES.heldCarts, { keyPath: "id" });
      ensureStore(db, OFFLINE_STORES.offlineSalesQueue, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("تعذر فتح التخزين المحلي."));
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | null> {
  if (!canUseIdb()) {
    return null;
  }

  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const request = run(store);
      if (!request) {
        tx.oncomplete = () => resolve(null);
        tx.onerror = () => reject(tx.error);
        return;
      }
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

export async function kvGet<T>(key: string): Promise<T | null> {
  return withStore<T>(OFFLINE_STORES.kv, "readonly", (store) => store.get(key));
}

export async function kvSet(key: string, value: unknown): Promise<boolean> {
  if (!canUseIdb() || writesFrozen) {
    return false;
  }

  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORES.kv, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(OFFLINE_STORES.kv).put(value, key);
    });
    return true;
  } catch {
    return false;
  }
}

let writesFrozen = false;

/** Drops cached shell and page data while keeping queued sales and frozen snapshots. */
export async function clearCachedShells(): Promise<void> {
  if (!canUseIdb()) {
    return;
  }

  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([OFFLINE_STORES.kv, OFFLINE_STORES.storeSettings], "readwrite");
      const kv = tx.objectStore(OFFLINE_STORES.kv);
      kv.delete("shell");
      kv.delete("store_settings.current");
      kv.delete(IDBKeyRange.bound("module.", "module.\uffff"));
      tx.objectStore(OFFLINE_STORES.storeSettings).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  } catch (error) {
    console.warn("clearing cached shell failed", error);
  }
}

/** Clears every store and blocks later writes until the page reloads. */
export async function clearOfflineDb(): Promise<boolean> {
  if (!canUseIdb()) {
    return true;
  }

  writesFrozen = true;
  try {
    const db = await openOfflineDb();
    const names = Array.from(db.objectStoreNames);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(names, "readwrite");
      for (const name of names) {
        tx.objectStore(name).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch (error) {
    console.error("clearing offline storage failed", error);
    return false;
  }
}

async function replaceAll(
  storeName: string,
  rows: Array<Record<string, unknown>>,
): Promise<boolean> {
  if (!canUseIdb() || writesFrozen) {
    return false;
  }

  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      store.clear();
      for (const row of rows) {
        store.put(row);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

async function getAll<T>(storeName: string): Promise<T[]> {
  if (!canUseIdb()) {
    return [];
  }

  try {
    const db = await openOfflineDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => resolve((request.result as T[]) ?? []);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return [];
  }
}

export async function persistOfflineProducts(
  products: OfflineProductRecord[],
): Promise<boolean> {
  await kvSet("products.catalog", products);
  return replaceAll(
    OFFLINE_STORES.products,
    products.map((product) => ({ ...product })),
  );
}

export async function readOfflineProducts(): Promise<OfflineProductRecord[]> {
  const rows = await getAll<OfflineProductRecord>(OFFLINE_STORES.products);
  if (rows.length > 0) {
    return rows;
  }

  const cached = await kvGet<OfflineProductRecord[]>("products.catalog");
  return Array.isArray(cached) ? cached : [];
}

export async function persistOfflineStoreSettings(
  settings: Record<string, unknown>,
): Promise<boolean> {
  await kvSet("store_settings.current", settings);
  return replaceAll(OFFLINE_STORES.storeSettings, [
    { id: "current", ...settings },
  ]);
}

export async function readOfflineStoreSettings<T>(): Promise<T | null> {
  const rows = await getAll<T & { id?: string }>(OFFLINE_STORES.storeSettings);
  const current = rows.find((row) => row.id === "current") ?? rows[0];
  if (current) {
    return current;
  }
  return kvGet<T>("store_settings.current");
}

export async function persistOfflineProfile(
  profile: Record<string, unknown> & { id: string },
): Promise<boolean> {
  if (!canUseIdb() || writesFrozen || !profile.id) {
    return false;
  }

  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORES.profiles, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.objectStore(OFFLINE_STORES.profiles).put(profile);
    });
    await kvSet("profiles.current", profile);
    return true;
  } catch {
    return false;
  }
}

export async function readOfflineProfile<T extends { id?: string }>(): Promise<T | null> {
  const cached = await kvGet<T>("profiles.current");
  if (cached?.id) {
    return cached;
  }
  const rows = await getAll<T>(OFFLINE_STORES.profiles);
  return rows[0] ?? null;
}

export async function persistOfflineHeldCarts(
  carts: Array<{ id: string; held_at?: string }>,
): Promise<boolean> {
  await kvSet("pos.held-carts", carts);
  return replaceAll(
    OFFLINE_STORES.heldCarts,
    carts.map((cart) => ({
      id: cart.id,
      held_at: cart.held_at ?? "",
      payload: cart,
    })),
  );
}

export async function readOfflineHeldCarts<T>(): Promise<T[]> {
  const rows = await getAll<OfflineHeldCartRecord>(OFFLINE_STORES.heldCarts);
  if (rows.length > 0) {
    return rows.map((row) => row.payload as T);
  }
  const cached = await kvGet<T[]>("pos.held-carts");
  return Array.isArray(cached) ? cached : [];
}

export async function persistOfflineSalesQueue(
  sales: Array<{ id: string; idempotency_key?: string; queued_at?: string; status?: string }>,
): Promise<boolean> {
  await kvSet("pos.offline-sales", sales);
  return replaceAll(
    OFFLINE_STORES.offlineSalesQueue,
    sales.map((sale) => ({
      id: sale.id,
      idempotency_key: sale.idempotency_key || sale.id,
      queued_at: sale.queued_at ?? "",
      status: sale.status ?? "pending",
      payload: sale,
    })),
  );
}

export async function readOfflineSalesQueue<T>(): Promise<T[]> {
  const rows = await getAll<OfflineSaleQueueRecord>(OFFLINE_STORES.offlineSalesQueue);
  if (rows.length > 0) {
    return rows.map((row) => row.payload as T);
  }
  const cached = await kvGet<T[]>("pos.offline-sales");
  return Array.isArray(cached) ? cached : [];
}

export function normalizeCatalogProducts(input: unknown): OfflineProductRecord[] {
  if (!input || typeof input !== "object") {
    return [];
  }

  const source = input as { products?: unknown };
  const rows = Array.isArray(source.products)
    ? source.products
    : Array.isArray(input)
      ? input
      : [];

  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") {
      return [];
    }
    const product = row as Record<string, unknown>;
    if (typeof product.id !== "string" || typeof product.name !== "string") {
      return [];
    }

    const price =
      typeof product.sale_price_minor === "number"
        ? product.sale_price_minor
        : typeof product.price === "number"
          ? product.price
          : 0;
    const wholesale =
      typeof product.wholesale_price_minor === "number"
        ? product.wholesale_price_minor
        : typeof product.wholesale_price === "number"
          ? product.wholesale_price
          : price;
    const stock =
      typeof product.stock_qty === "number"
        ? product.stock_qty
        : typeof product.stock_qty_milli === "number"
          ? product.stock_qty_milli / 1000
          : 0;

    return [
      {
        id: product.id,
        name: product.name,
        barcode: typeof product.barcode === "string" ? product.barcode : null,
        price,
        wholesale_price: wholesale,
        stock_qty: stock,
        category_id:
          typeof product.category_id === "string" ? product.category_id : null,
        is_active: product.is_active !== false,
      },
    ];
  });
}
