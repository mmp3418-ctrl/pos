import assert from "node:assert/strict";
import test from "node:test";

import { ean13CheckDigit, extractGeneratedBarcode, generateLocalEan13, isEan13, normalizeBarcode } from "./barcode.ts";

test("normalizeBarcode strips scanner Enter and extra space", () => {
  assert.equal(normalizeBarcode(" 1234567890128\r\n"), "1234567890128");
  assert.equal(normalizeBarcode("ABC\t  99"), "ABC 99");
});

test("local EAN-13 includes a valid check digit", () => {
  const code = generateLocalEan13();
  assert.equal(code.length, 13);
  assert.equal(isEan13(code), true);
  assert.equal(ean13CheckDigit(code.slice(0, 12)), code[12]);
});

test("RPC payload unwraps barcode from several envelopes", () => {
  assert.equal(extractGeneratedBarcode("5901234123457"), "5901234123457");
  assert.equal(extractGeneratedBarcode({ barcode: " 111 " }), "111");
  assert.equal(extractGeneratedBarcode({ data: { code: "222\n" } }), "222");
});
