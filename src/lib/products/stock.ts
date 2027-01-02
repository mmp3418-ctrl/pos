import { decimal, fixed, parseFixedNumber } from "@/lib/offline/amounts";

const STOCK_KEYS = ["stock_qty", "stock", "quantity", "initial_stock"] as const;

function presentQty(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

/** Reads quantity from `stock_qty`, then `stock` / `quantity` when the canonical column is empty or zero. */
export function readProductQty(row: Record<string, unknown> | null | undefined): unknown {
  if (!row) {
    return 0;
  }
  let zero: unknown = 0;
  let sawZero = false;
  for (const key of STOCK_KEYS) {
    const value = row[key];
    if (!presentQty(value)) {
      continue;
    }
    const amount = parseFixedNumber(value);
    if (amount !== null && amount !== 0) {
      return value;
    }
    if (!sawZero) {
      zero = value;
      sawZero = true;
    }
  }
  return sawZero ? zero : 0;
}

/** Canonical thousandths string used on local product objects. */
export function productQtyDecimal(row: Record<string, unknown> | null | undefined): string {
  return decimal(fixed(readProductQty(row)));
}

/** Keeps `stock_qty`, `stock`, and `quantity` equal so every screen shows the same amount. */
export function withProductQty<T extends Record<string, unknown>>(row: T, qty: unknown = readProductQty(row)): T & {
  stock_qty: string;
  stock: string;
  quantity: string;
} {
  const value = decimal(fixed(qty));
  return { ...row, stock_qty: value, stock: value, quantity: value };
}

export function productQtyNumber(row: Record<string, unknown> | null | undefined): number {
  return parseFixedNumber(readProductQty(row)) ?? 0;
}
