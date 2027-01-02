import assert from "node:assert/strict";
import test from "node:test";

import { defaultCartAddMilli, isFractionalUnit, normalizeProductUnit, qtyButtonDeltaMilli, qtyInputStep } from "./units.ts";

test("liter aliases normalize to ليتر", () => {
  assert.equal(normalizeProductUnit("ليتر"), "ليتر");
  assert.equal(normalizeProductUnit("لتر"), "ليتر");
  assert.equal(normalizeProductUnit("liter"), "ليتر");
  assert.equal(normalizeProductUnit(""), "قطعة");
});

test("liter and gallon use fractional steps", () => {
  assert.equal(isFractionalUnit("ليتر"), true);
  assert.equal(qtyInputStep("ليتر"), "0.001");
  assert.equal(qtyButtonDeltaMilli("ليتر"), 100);
  assert.equal(qtyInputStep("قطعة"), "any");
  assert.equal(qtyButtonDeltaMilli("قطعة"), 1000);
});

test("adding a liter uses one unit or the remaining fraction", () => {
  assert.equal(defaultCartAddMilli(2500, "ليتر"), 1000);
  assert.equal(defaultCartAddMilli(750, "ليتر"), 750);
  assert.equal(defaultCartAddMilli(750, "قطعة"), 0);
});
