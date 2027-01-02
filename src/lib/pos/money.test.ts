import assert from "node:assert/strict";
import test from "node:test";

import { computeCartTotals, formatQty, lineTotalMinor, majorToMinor, milliToQtyString, qtyToMilli, splitCoversTotal, splitSum } from "./money.ts";

test("money and quantity stay in integer units", () => {
  assert.equal(majorToMinor("1.250"), 1250);
  assert.equal(qtyToMilli("٢,٥"), 2500);
  assert.equal(milliToQtyString(2500), "2.500");
  assert.equal(lineTotalMinor(1250, 2000), 2500);
  assert.equal(formatQty(1000, "en-US"), "1");
});

test("cart totals and split payment stay in minor units", () => {
  assert.equal(
    computeCartTotals([
      { unit_price_minor: 1000, qty_milli: 1000 },
      { unit_price_minor: 2000, qty_milli: 2500 },
    ]).totalMinor,
    6000,
  );
  assert.equal(splitSum({ cash_minor: 1000, card_minor: 500, transfer_minor: 500 }), 2000);
  assert.equal(splitCoversTotal({ cash_minor: 1000, card_minor: 500, transfer_minor: 500 }, 2000), true);
  assert.equal(splitCoversTotal({ cash_minor: 1000, card_minor: 0, transfer_minor: 0 }, 2000), false);
});
