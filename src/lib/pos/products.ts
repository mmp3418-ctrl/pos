import { createClient } from "@/lib/supabase/client";
import { idbGet, idbGetAll, idbPutAll, persistStockDeduction, POS_PRODUCTS, STOCK_APPLIED } from "@/lib/pos/idb";
import { majorToMinor, minorToNumeric, qtyToMilli } from "@/lib/pos/money";
import { notifyProductsChanged } from "@/lib/products/bus";
import { deductStockOnce, mirroredStockQuantity, restoreStockOnce, shouldKeepLocalStock } from "@/lib/products/stock";
import { DEFAULT_PRODUCT_UNIT, normalizeProductUnit } from "@/lib/products/units";
import { sinceForPull } from "@/lib/sync/cursor";
import { isLocalNewer } from "@/lib/sync/merge-list";
import type { CartItem, PosProduct } from "@/lib/pos/types";

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function asInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  return null;
}

function readStockMilli(row: Record<string, unknown>): number {
  const direct = asInteger(row.stock_milli);
  if (direct !== null) {
    return direct;
  }
  for (const key of ["stock", "quantity", "stock_qty"]) {
    if (row[key] === undefined || row[key] === null || row[key] === "") {
      continue;
    }
    return qtyToMilli(row[key] as string | number);
  }
  return 0;
}

function readPriceMinor(row: Record<string, unknown>): number {
  const direct = asInteger(row.price_minor) ?? asInteger(row.sale_price_minor);
  if (direct !== null) {
    return direct;
  }
  for (const key of ["price", "sale_price"]) {
    if (row[key] === undefined || row[key] === null || row[key] === "") {
      continue;
    }
    return majorToMinor(row[key] as string | number);
  }
  return 0;
}

function withMirroredStock<T extends Record<string, unknown>>(row: T, stockMilli: number): T & { stock: number; quantity: number; stock_milli: number } {
  return { ...row, ...mirroredStockQuantity(minorToNumeric(stockMilli, 3)), stock_milli: stockMilli };
}

export function mapProductRow(row: Record<string, unknown>, pinnedIds: ReadonlySet<string>): PosProduct {
  const id = asText(row.id);
  const wholesaleDirect = asInteger(row.wholesale_price_minor);
  return {
    id,
    name: asText(row.name),
    barcode: asText(row.barcode) || null,
    sku: asText(row.sku) || null,
    unit: normalizeProductUnit(asText(row.unit) || asText(row.uom) || asText(row.unit_name)),
    sale_price_minor: readPriceMinor(row),
    wholesale_price_minor: wholesaleDirect ?? (row.wholesale_price != null && row.wholesale_price !== "" ? majorToMinor(row.wholesale_price as string | number) : 0),
    stock_milli: readStockMilli(row),
    min_stock_milli: row.min_stock_milli != null && row.min_stock_milli !== ""
      ? (asInteger(row.min_stock_milli) ?? qtyToMilli(row.min_stock_milli as string | number))
      : row.min_stock != null && row.min_stock !== ""
        ? qtyToMilli(row.min_stock as string | number)
        : 0,
    is_pinned: row.is_pinned === true || pinnedIds.has(id),
    is_active: row.is_active !== false,
    updated_at: asText(row.updated_at) || asText(row.stock_updated_at) || undefined,
    stock_updated_at: asText(row.stock_updated_at) || asText(row.updated_at) || undefined,
  };
}

export async function loadLocalProducts(): Promise<PosProduct[]> {
  try {
    const rows = await idbGetAll<Record<string, unknown>>(POS_PRODUCTS);
    return rows.map((row) => mapProductRow(row, new Set()));
  } catch (error) {
    console.warn("reading local products failed", error);
    return [];
  }
}

export async function saveLocalProducts(products: PosProduct[]): Promise<void> {
  const existing = await idbGetAll<Record<string, unknown>>(POS_PRODUCTS);
  const previous = new Map(existing.map((row) => [asText(row.id), row]));
  const records = products.map((product) => {
    const current = previous.get(product.id) ?? {};
    return withMirroredStock(
      {
        ...current,
        ...product,
        sale_price_minor: product.sale_price_minor,
        price_minor: product.sale_price_minor,
        wholesale_price_minor: product.wholesale_price_minor ?? asInteger(current.wholesale_price_minor) ?? 0,
        updated_at: product.updated_at || product.stock_updated_at || asText(current.updated_at) || new Date().toISOString(),
        stock_updated_at: product.stock_updated_at || product.updated_at || asText(current.stock_updated_at) || undefined,
      },
      product.stock_milli,
    );
  });
  await idbPutAll(POS_PRODUCTS, records);
  notifyProductsChanged();
}

export async function applySaleStockOnce(
  idempotencyKey: string,
  products: PosProduct[],
  items: CartItem[],
): Promise<PosProduct[]> {
  const already = await idbGet<{ idempotency_key: string }>(STOCK_APPLIED, idempotencyKey);
  if (already) {
    return loadLocalProducts();
  }
  const now = new Date().toISOString();
  const deducted = deductStockOnce(products, items, new Set(), idempotencyKey, now);
  if (!deducted.applied) {
    return products;
  }
  const existing = await idbGetAll<Record<string, unknown>>(POS_PRODUCTS);
  const previous = new Map(existing.map((row) => [asText(row.id), row]));
  const records = deducted.products.map((product) =>
    withMirroredStock(
      {
        ...(previous.get(product.id) ?? {}),
        ...product,
        sale_price_minor: product.sale_price_minor,
        price_minor: product.sale_price_minor,
        wholesale_price_minor: product.wholesale_price_minor ?? 0,
        updated_at: product.updated_at || now,
        stock_updated_at: product.stock_updated_at || now,
      },
      product.stock_milli,
    ),
  );
  const wrote = await persistStockDeduction(idempotencyKey, records);
  if (!wrote) {
    return loadLocalProducts();
  }
  notifyProductsChanged();
  return deducted.products;
}

export function returnStockKey(idempotencyKey: string): string {
  return `return:${idempotencyKey}`;
}

export async function applyReturnStockOnce(
  idempotencyKey: string,
  items: CartItem[],
): Promise<PosProduct[]> {
  const key = returnStockKey(idempotencyKey);
  const already = await idbGet<{ idempotency_key: string }>(STOCK_APPLIED, key);
  const current = await loadLocalProducts();
  if (already) {
    return current;
  }
  const now = new Date().toISOString();
  const restored = restoreStockOnce(current, items, new Set(), key, now);
  if (!restored.applied) {
    return current;
  }
  const existing = await idbGetAll<Record<string, unknown>>(POS_PRODUCTS);
  const previous = new Map(existing.map((row) => [asText(row.id), row]));
  const records = restored.products.map((product) =>
    withMirroredStock(
      {
        ...(previous.get(product.id) ?? {}),
        ...product,
        sale_price_minor: product.sale_price_minor,
        price_minor: product.sale_price_minor,
        wholesale_price_minor: product.wholesale_price_minor ?? 0,
        updated_at: product.updated_at || now,
        stock_updated_at: product.stock_updated_at || now,
      },
      product.stock_milli,
    ),
  );
  const wrote = await persistStockDeduction(key, records);
  if (!wrote) {
    return loadLocalProducts();
  }
  notifyProductsChanged();
  return restored.products;
}

export async function fetchCloudProducts(
  pinnedIds: ReadonlySet<string>,
): Promise<{ rows: PosProduct[]; incremental: boolean }> {
  const client = createClient();
  const since = sinceForPull("products");
  const selects = [
    "id, name, barcode, sku, price, wholesale_price, stock, quantity, min_stock, unit, is_pinned, is_active, updated_at",
    "id, name, barcode, sku, price, wholesale_price, stock, quantity, is_pinned, is_active, updated_at",
    "id, name, barcode, price, wholesale_price, stock, quantity, unit, is_pinned, is_active, updated_at",
    "id, name, price, wholesale_price, stock, quantity, is_pinned, is_active, updated_at",
    "id, name, sale_price, wholesale_price, stock_qty, stock, quantity, is_pinned, is_active, updated_at",
  ];
  for (const useSince of since ? [true, false] : [false]) {
    for (const columns of selects) {
      let query = client.from("products").select(columns).order("name");
      if (useSince && since) {
        query = query.gt("updated_at", since);
      }
      const result = await query;
      if (!result.error) {
        return {
          incremental: Boolean(useSince && since),
          rows: (result.data ?? []).map((row) => mapProductRow(row as unknown as Record<string, unknown>, pinnedIds)),
        };
      }
    }
  }
  throw new Error("cloud products unavailable");
}

export function mergeProducts(
  local: PosProduct[],
  remote: PosProduct[],
  heldStock: Map<string, number>,
  wipeMissing = false,
): PosProduct[] {
  const byId = new Map(local.map((product) => [product.id, product]));
  const remoteIds = new Set(remote.map((product) => product.id));
  for (const product of remote) {
    const current = byId.get(product.id);
    const hold = heldStock.get(product.id);
    if (current && (shouldKeepLocalStock(current, product) || isLocalNewer(current, product))) {
      byId.set(product.id, {
        ...product,
        name: current.name || product.name,
        barcode: current.barcode ?? product.barcode,
        sku: current.sku ?? product.sku,
        unit: current.unit || product.unit || DEFAULT_PRODUCT_UNIT,
        stock_milli: hold !== undefined ? Math.min(current.stock_milli, hold) : current.stock_milli,
        min_stock_milli: current.min_stock_milli,
        wholesale_price_minor: current.wholesale_price_minor ?? product.wholesale_price_minor,
        updated_at: current.updated_at,
        stock_updated_at: current.stock_updated_at || current.updated_at,
        is_pinned: product.is_pinned || current.is_pinned,
      });
      continue;
    }
    const stock = hold !== undefined ? Math.min(product.stock_milli, hold) : product.stock_milli;
    byId.set(product.id, {
      ...product,
      barcode: product.barcode ?? current?.barcode ?? null,
      sku: product.sku ?? current?.sku ?? null,
      unit: product.unit || current?.unit || DEFAULT_PRODUCT_UNIT,
      stock_milli: stock,
      min_stock_milli: product.min_stock_milli ?? current?.min_stock_milli ?? 0,
      is_pinned: product.is_pinned || current?.is_pinned === true,
    });
  }
  if (wipeMissing) {
    for (const id of [...byId.keys()]) {
      if (!remoteIds.has(id)) {
        byId.delete(id);
      }
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
