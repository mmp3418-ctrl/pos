import { parseFixedNumber } from "@/lib/offline/amounts";
import { holdLocalStock, invalidateMirror } from "@/lib/offline/mirror";
import { localStoreAvailable, mutateState, readState } from "@/lib/offline/store";
import { productQtyNumber, withProductQty } from "@/lib/products/stock";

type SoldLine = { product_id: string; qty: number };

function soldQty(lines: readonly SoldLine[]): Map<string, number> {
  const sold = new Map<string, number>();
  for (const line of lines) {
    if (!line.product_id || !(line.qty > 0)) {
      continue;
    }
    sold.set(line.product_id, (sold.get(line.product_id) ?? 0) + line.qty);
  }
  return sold;
}

/** Holds the opening quantity so a defaulted cloud zero cannot wipe a newly saved product. */
export async function holdCreatedStock(productId: string): Promise<void> {
  if (!localStoreAvailable() || !productId) {
    return;
  }
  const state = await readState(["products"]);
  const product = state.tables.products.get(productId);
  if (product) {
    holdLocalStock(productId, Math.max(0, productQtyNumber(product)));
  }
}

/** Holds the current local stock so a stale pull cannot put sold quantities back. */
export async function holdSoldStock(lines: readonly SoldLine[]): Promise<void> {
  if (!localStoreAvailable()) {
    return;
  }
  const sold = soldQty(lines);
  if (sold.size === 0) {
    return;
  }
  const state = await readState(["products"]);
  for (const productId of sold.keys()) {
    const product = state.tables.products.get(productId);
    if (product) {
      holdLocalStock(productId, Math.max(0, parseFixedNumber(product.stock_qty) ?? 0));
    }
  }
}

/** Decrements IndexedDB stock for a sale that never entered the local operation log. */
export async function decrementLocalStock(lines: readonly SoldLine[]): Promise<void> {
  const sold = soldQty(lines);
  if (sold.size === 0) {
    return;
  }
  if (localStoreAvailable()) {
    await mutateState((state) => {
      for (const [productId, qty] of sold) {
        const product = state.tables.products.get(productId);
        if (!product) {
          continue;
        }
        const next = Math.max(0, (parseFixedNumber(product.stock_qty) ?? 0) - qty);
        state.tables.products.set(productId, withProductQty({ ...product }, next));
        holdLocalStock(productId, next);
      }
    });
  }
  invalidateMirror(["products", "stock_movements"]);
}
