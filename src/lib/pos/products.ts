import { createClient } from "@/lib/supabase/client";
import { idbGetAll, idbPutAll, POS_PRODUCTS } from "@/lib/pos/idb";
import { majorToMinor, qtyToMilli } from "@/lib/pos/money";
import type { CartItem, PosProduct } from "@/lib/pos/types";

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function firstQty(row: Record<string, unknown>): unknown {
  for (const key of ["stock_qty", "stock", "quantity"]) {
    const value = row[key];
    if (value !== undefined && value !== null && value !== "") {
      const amount = qtyToMilli(value as string | number);
      if (amount !== 0) {
        return value;
      }
    }
  }
  return row.stock_qty ?? row.stock ?? row.quantity ?? 0;
}

export function mapProductRow(row: Record<string, unknown>, pinnedIds: ReadonlySet<string>): PosProduct {
  const id = asText(row.id);
  return {
    id,
    name: asText(row.name) || "صنف",
    barcode: asText(row.barcode) || null,
    sku: asText(row.sku) || null,
    sale_price_minor: majorToMinor(asText(row.sale_price) || "0"),
    stock_milli: qtyToMilli(firstQty(row) as string | number),
    is_pinned: row.is_pinned === true || pinnedIds.has(id),
    is_active: row.is_active !== false,
  };
}

export async function loadLocalProducts(): Promise<PosProduct[]> {
  try {
    return await idbGetAll<PosProduct>(POS_PRODUCTS);
  } catch (error) {
    console.warn("reading local products failed", error);
    return [];
  }
}

export async function saveLocalProducts(products: PosProduct[]): Promise<void> {
  await idbPutAll(POS_PRODUCTS, products);
}

export function deductLocalStock(products: PosProduct[], items: CartItem[]): PosProduct[] {
  const sold = new Map<string, number>();
  for (const item of items) {
    sold.set(item.product_id, (sold.get(item.product_id) ?? 0) + item.qty_milli);
  }
  return products.map((product) => {
    const qty = sold.get(product.id);
    if (!qty) {
      return product;
    }
    return { ...product, stock_milli: Math.max(0, product.stock_milli - qty) };
  });
}

export function restoreLocalStock(products: PosProduct[], items: CartItem[]): PosProduct[] {
  const restored = new Map<string, number>();
  for (const item of items) {
    restored.set(item.product_id, (restored.get(item.product_id) ?? 0) + item.qty_milli);
  }
  return products.map((product) => {
    const qty = restored.get(product.id);
    if (!qty) {
      return product;
    }
    return { ...product, stock_milli: product.stock_milli + qty };
  });
}

export async function fetchCloudProducts(pinnedIds: ReadonlySet<string>): Promise<PosProduct[]> {
  const client = createClient();
  const query = await client
    .from("products")
    .select("id, name, barcode, sku, sale_price, stock_qty, stock, quantity, is_pinned, is_active")
    .order("name");
  if (query.error) {
    const fallback = await client.from("products").select("id, name, barcode, sku, sale_price, stock_qty, is_active");
    if (fallback.error) {
      throw new Error(fallback.error.message || query.error.message || "تعذر تحميل المنتجات من السحابة.");
    }
    return (fallback.data ?? []).map((row) => mapProductRow(row as Record<string, unknown>, pinnedIds));
  }
  return (query.data ?? []).map((row) => mapProductRow(row as Record<string, unknown>, pinnedIds));
}

export function mergeProducts(local: PosProduct[], remote: PosProduct[], heldStock: Map<string, number>): PosProduct[] {
  const byId = new Map(local.map((product) => [product.id, product]));
  for (const product of remote) {
    const hold = heldStock.get(product.id);
    const current = byId.get(product.id);
    if (hold !== undefined) {
      byId.set(product.id, { ...product, stock_milli: Math.min(product.stock_milli, hold), is_pinned: product.is_pinned || current?.is_pinned === true });
      continue;
    }
    byId.set(product.id, { ...product, is_pinned: product.is_pinned || current?.is_pinned === true });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
