import assert from "node:assert/strict";
import test from "node:test";

import { productQtyNumber, readProductQty, withProductQty } from "./stock";

test("quantity prefers a non-zero alias when stock_qty was stored as zero", () => {
  assert.equal(productQtyNumber({ stock_qty: 0, stock: 8, quantity: 0 }), 8);
  assert.equal(productQtyNumber({ stock_qty: "0", quantity: "4.5" }), 4.5);
  assert.equal(readProductQty({ stock: "12,5" }), "12,5");
});

test("sold-out rows stay zero when every alias is zero", () => {
  assert.equal(productQtyNumber({ stock_qty: 0, stock: 0, quantity: 0 }), 0);
  assert.equal(withProductQty({ id: "p1" }, 3).stock_qty, "3.000");
});
