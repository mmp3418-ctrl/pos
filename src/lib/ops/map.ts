import { cartLineTotal, majorToMinor, qtyToMilli } from "@/lib/pos/money";
import type { CartItem, PaymentMethod, PosInvoice } from "@/lib/pos/types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function asPayment(value: unknown): PaymentMethod {
  if (value === "card" || value === "transfer" || value === "mixed") {
    return value;
  }
  return "cash";
}

function asMinorField(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function asMajorMoney(value: unknown): number {
  if (value == null || value === "") {
    return 0;
  }
  return majorToMinor(value as string | number);
}

function asMajorQty(value: unknown): number {
  if (value == null || value === "") {
    return 0;
  }
  return qtyToMilli(value as string | number);
}

export function mapCartItem(row: unknown): CartItem | null {
  const body = asRecord(row);
  if (!body) {
    return null;
  }
  const product_id = asText(body.product_id ?? body.id);
  if (!product_id) {
    return null;
  }
  return {
    product_id,
    name: asText(body.name),
    unit: asText(body.unit) || "قطعة",
    unit_price_minor: asMinorField(body.unit_price_minor) ?? asMajorMoney(body.unit_price ?? body.price),
    qty_milli: asMinorField(body.qty_milli) ?? asMajorQty(body.qty ?? body.quantity),
    wholesale_price_minor: asMinorField(body.wholesale_price_minor) ?? asMajorMoney(body.wholesale_price),
  };
}

export function mapSaleRow(row: Record<string, unknown>): PosInvoice | null {
  const id = asText(row.id ?? row.idempotency_key);
  if (!id) {
    return null;
  }
  const rawItems = Array.isArray(row.items) ? row.items : Array.isArray(row.sale_items) ? row.sale_items : [];
  const items = rawItems.map(mapCartItem).filter((item): item is CartItem => item !== null);
  const computed = items.reduce((sum, item) => sum + cartLineTotal(item), 0);
  const total_minor = asMinorField(row.total_minor) ?? (asMajorMoney(row.total ?? row.grand_total) || computed);
  return {
    id,
    idempotency_key: asText(row.idempotency_key) || id,
    invoice_number: asText(row.invoice_number) || `فاتورة-${id.slice(0, 8)}`,
    created_at: asText(row.created_at) || new Date().toISOString(),
    payment_method: asPayment(row.payment_method),
    items,
    subtotal_minor: computed || total_minor,
    total_minor,
    paid_minor: total_minor,
    split: null,
    sync_status: "synced",
    last_error: null,
  };
}
