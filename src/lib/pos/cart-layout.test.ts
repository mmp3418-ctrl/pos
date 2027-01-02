import assert from "node:assert/strict";
import test from "node:test";

import { CART_HEIGHT_MAX, CART_WIDTH_MIN, DEFAULT_CART_SIZE, normalizeCartSize } from "./cart-layout";

test("cart size stays within the allowed width and height", () => {
  assert.deepEqual(normalizeCartSize(null), DEFAULT_CART_SIZE);
  assert.equal(normalizeCartSize({ widthRem: 10, heightPct: 10 }).widthRem, CART_WIDTH_MIN);
  assert.equal(normalizeCartSize({ widthRem: 90, heightPct: 200 }).heightPct, CART_HEIGHT_MAX);
  assert.equal(normalizeCartSize({ widthRem: 33.4, heightPct: 77.2 }).widthRem, 33);
});
