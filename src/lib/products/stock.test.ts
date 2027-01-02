import assert from "node:assert/strict";
import test from "node:test";

import { deductStockOnce, mirroredStockQuantity, restoreStockOnce, shouldKeepLocalStock } from "./stock.ts";

test("the same sale key never deducts stock twice", () => {
  const products = [{ id: "p1", stock_milli: 5000, updated_at: "2026-01-01T00:00:00.000Z" }];
  const items = [{ product_id: "p1", qty_milli: 2000 }];
  const first = deductStockOnce(products, items, new Set(), "sale-1", "2026-01-02T00:00:00.000Z");
  assert.equal(first.applied, true);
  assert.equal(first.products[0]?.stock_milli, 3000);
  const second = deductStockOnce(first.products, items, new Set(["sale-1"]), "sale-1", "2026-01-02T00:00:01.000Z");
  assert.equal(second.applied, false);
  assert.equal(second.products[0]?.stock_milli, 3000);
});

test("a fresher local deduction is not overwritten by a stale pull", () => {
  assert.equal(
    shouldKeepLocalStock({ stock_updated_at: "2026-01-02T10:00:00.000Z" }, { updated_at: "2026-01-02T09:59:00.000Z" }),
    true,
  );
  assert.equal(
    shouldKeepLocalStock({ updated_at: "2026-01-02T09:00:00.000Z" }, { stock_updated_at: "2026-01-02T10:00:00.000Z" }),
    false,
  );
});

test("stock and quantity stay equal in the upsert payload", () => {
  assert.deepEqual(mirroredStockQuantity("12.000"), { stock: 12, quantity: 12 });
  assert.deepEqual(mirroredStockQuantity("2.500"), { stock: 2.5, quantity: 2.5 });
});

test("the same return key never restocks twice", () => {
  const products = [{ id: "p1", stock_milli: 3000 }];
  const items = [{ product_id: "p1", qty_milli: 2000 }];
  const first = restoreStockOnce(products, items, new Set(), "return-1", "2026-01-03T00:00:00.000Z");
  assert.equal(first.applied, true);
  assert.equal(first.products[0]?.stock_milli, 5000);
  const second = restoreStockOnce(first.products, items, new Set(["return-1"]), "return-1", "2026-01-03T00:00:01.000Z");
  assert.equal(second.applied, false);
  assert.equal(second.products[0]?.stock_milli, 5000);
});
