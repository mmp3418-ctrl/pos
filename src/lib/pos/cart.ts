import type { CartItem } from "@/lib/pos/types";

export const CART_STORAGE_KEY = "manzuma.pos-cart.v1";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseCartItem(value: unknown): CartItem | null {
  const row = asRecord(value);
  if (!row) {
    return null;
  }
  const product_id = typeof row.product_id === "string" ? row.product_id : "";
  const name = typeof row.name === "string" ? row.name.trim() : "";
  const unit_price_minor = typeof row.unit_price_minor === "number" && Number.isInteger(row.unit_price_minor) ? row.unit_price_minor : null;
  const qty_milli = typeof row.qty_milli === "number" && Number.isInteger(row.qty_milli) ? row.qty_milli : null;
  const unit = typeof row.unit === "string" && row.unit.trim() ? row.unit.trim() : "قطعة";
  if (!product_id || !name || unit_price_minor == null || unit_price_minor < 0 || qty_milli == null || qty_milli <= 0) {
    return null;
  }
  return {
    product_id,
    name,
    unit,
    unit_price_minor,
    qty_milli,
    wholesale_price_minor:
      typeof row.wholesale_price_minor === "number" && Number.isInteger(row.wholesale_price_minor) && row.wholesale_price_minor >= 0
        ? row.wholesale_price_minor
        : 0,
  };
}

export function parseCart(value: unknown): CartItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(parseCartItem).filter((item): item is CartItem => item !== null);
}

export function readCart(): CartItem[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    return parseCart(JSON.parse(raw));
  } catch (error) {
    console.warn("reading cart failed", error);
    return [];
  }
}

export function writeCart(items: CartItem[]): CartItem[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch (error) {
      console.warn("saving cart failed", error);
    }
  }
  return items;
}

export function clearCart(): void {
  writeCart([]);
}
