export type StockItem = { product_id: string; qty_milli: number };

export type StockRecord = {
  id: string;
  stock_milli: number;
  updated_at?: string;
  stock_updated_at?: string;
};

export function stockTimestamp(row: { updated_at?: string; stock_updated_at?: string } | null | undefined): number {
  const raw = row?.stock_updated_at || row?.updated_at || "";
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function shouldKeepLocalStock(
  local: { updated_at?: string; stock_updated_at?: string } | null | undefined,
  remote: { updated_at?: string; stock_updated_at?: string } | null | undefined,
): boolean {
  return stockTimestamp(local) > stockTimestamp(remote);
}

export function deductStockOnce<T extends StockRecord>(
  products: T[],
  items: StockItem[],
  appliedKeys: ReadonlySet<string>,
  idempotencyKey: string,
  now: string,
): { products: T[]; applied: boolean } {
  if (!idempotencyKey || appliedKeys.has(idempotencyKey)) {
    return { products, applied: false };
  }
  const sold = new Map<string, number>();
  for (const item of items) {
    sold.set(item.product_id, (sold.get(item.product_id) ?? 0) + item.qty_milli);
  }
  return {
    applied: true,
    products: products.map((product) => {
      const qty = sold.get(product.id);
      if (!qty) {
        return product;
      }
      return {
        ...product,
        stock_milli: Math.max(0, product.stock_milli - qty),
        updated_at: now,
        stock_updated_at: now,
      };
    }),
  };
}

export function restoreStockOnce<T extends StockRecord>(
  products: T[],
  items: StockItem[],
  appliedKeys: ReadonlySet<string>,
  idempotencyKey: string,
  now: string,
): { products: T[]; applied: boolean } {
  if (!idempotencyKey || appliedKeys.has(idempotencyKey)) {
    return { products, applied: false };
  }
  const restored = new Map<string, number>();
  for (const item of items) {
    restored.set(item.product_id, (restored.get(item.product_id) ?? 0) + item.qty_milli);
  }
  return {
    applied: true,
    products: products.map((product) => {
      const qty = restored.get(product.id);
      if (!qty) {
        return product;
      }
      return {
        ...product,
        stock_milli: product.stock_milli + qty,
        updated_at: now,
        stock_updated_at: now,
      };
    }),
  };
}

export function mirroredStockQuantity(value: string | number): { stock: number; quantity: number } {
  const numeric = typeof value === "number" ? value : Number(value);
  return { stock: numeric, quantity: numeric };
}
