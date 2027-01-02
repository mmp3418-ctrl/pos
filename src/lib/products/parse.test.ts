import assert from "node:assert/strict";
import test from "node:test";

import { isPlaceholderProductName, parseNonNegativeAmount, validateProductDraft } from "./parse.ts";

test("entered product name is kept and never replaced with a placeholder", () => {
  const result = validateProductDraft({
    name: "  صابون سائل  ",
    price: "1,5",
    wholesale_price: "1",
    stock: "12,25",
  });
  assert.equal(result.errors.name, undefined);
  assert.equal(result.product?.name, "صابون سائل");
  assert.notEqual(result.product?.name, "منتج بدون اسم");
  assert.equal(isPlaceholderProductName("منتج بدون اسم"), true);
});

test("empty name is an error instead of a generated fallback", () => {
  const result = validateProductDraft({
    name: "   ",
    price: "1",
    wholesale_price: "1",
    stock: "1",
  });
  assert.equal(result.product, undefined);
  assert.ok(result.errors.name);
});

test("price and wholesale accept decimals and commas as integer minor units", () => {
  const result = validateProductDraft({
    name: "منظف",
    price: "2,750",
    wholesale_price: "2.5",
    stock: "3",
  });
  assert.deepEqual(result.errors, {});
  assert.equal(result.product?.price_minor, 2750);
  assert.equal(result.product?.wholesale_price_minor, 2500);
  assert.equal(result.product?.stock_milli, 3000);
});

test("empty stock is not coerced to zero", () => {
  const empty = parseNonNegativeAmount("", 3);
  assert.equal(empty.ok, false);
  if (!empty.ok) {
    assert.equal(empty.empty, true);
  }
  const result = validateProductDraft({
    name: "منظف",
    price: "1",
    wholesale_price: "1",
    stock: "",
  });
  assert.equal(result.product, undefined);
  assert.ok(result.errors.stock);
});

test("explicit zero stock is accepted", () => {
  const result = validateProductDraft({
    name: "منظف",
    price: "0",
    wholesale_price: "0",
    stock: "0",
  });
  assert.equal(result.product?.price_minor, 0);
  assert.equal(result.product?.wholesale_price_minor, 0);
  assert.equal(result.product?.stock_milli, 0);
});

test("negative amounts are rejected", () => {
  const result = validateProductDraft({
    name: "منظف",
    price: "-1",
    wholesale_price: "1",
    stock: "-2",
  });
  assert.ok(result.errors.price);
  assert.ok(result.errors.stock);
});

test("arabic decimals, fractions, and liters are accepted", () => {
  const result = validateProductDraft({
    name: "كلور",
    unit: "لتر",
    price: "١٫٥",
    wholesale_price: "1/2",
    stock: "1 1/2",
    min_stock: "0.25",
  });
  assert.deepEqual(result.errors, {});
  assert.equal(result.product?.unit, "ليتر");
  assert.equal(result.product?.price_minor, 1500);
  assert.equal(result.product?.wholesale_price_minor, 500);
  assert.equal(result.product?.stock_milli, 1500);
  assert.equal(result.product?.min_stock_milli, 250);
});

test("zero min stock is accepted", () => {
  const result = validateProductDraft({
    name: "منظف",
    unit: "قطعة",
    price: "1",
    wholesale_price: "1",
    stock: "0.75",
    min_stock: "0",
  });
  assert.equal(result.product?.stock_milli, 750);
  assert.equal(result.product?.min_stock_milli, 0);
});
