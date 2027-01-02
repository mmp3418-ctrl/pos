import assert from "node:assert/strict";
import test from "node:test";

import { parseCart, parseCartItem } from "./cart.ts";

test("cart parser keeps valid lines and drops broken ones", () => {
  const items = parseCart([
    { product_id: "p1", name: "صابون", unit_price_minor: 1500, qty_milli: 2000, wholesale_price_minor: 1000 },
    { product_id: "", name: "bad" },
    { name: "missing id", unit_price_minor: 1, qty_milli: 1000 },
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0]?.product_id, "p1");
  assert.equal(items[0]?.qty_milli, 2000);
  assert.equal(items[0]?.wholesale_price_minor, 1000);
});

test("zero or negative quantities are rejected", () => {
  assert.equal(parseCartItem({ product_id: "p1", name: "x", unit_price_minor: 1, qty_milli: 0 }), null);
  assert.equal(parseCartItem({ product_id: "p1", name: "x", unit_price_minor: -1, qty_milli: 1000 }), null);
});
