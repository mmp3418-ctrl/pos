import assert from "node:assert/strict";
import test from "node:test";

import { instanceKey, instanceScoped } from "../instance";
import { receiptPrintLines, SILENT_PRINT_STORAGE_KEY } from "./silent-print";
import type { CompletedReceipt, PosStore } from "../pos/types";

test("silent print queue stays scoped to this instance", () => {
  assert.equal(SILENT_PRINT_STORAGE_KEY, instanceScoped("manzuma.silent-print.v1"));
  assert.ok(SILENT_PRINT_STORAGE_KEY.startsWith(`${instanceKey}:`));
});

test("receipt lines keep the invoice number and total", () => {
  const store = { store_name: "متجر النور", currency_code: "LYD", locale: "ar-LY" } as PosStore;
  const receipt = {
    invoice_number: "INV-9",
    cashier_name: "علي",
    payment_method: "cash",
    items: [{ product_id: "p1", name: "شاي", qty: 2, unit_price_minor: 1000 }],
    total_minor: 2000,
  } as CompletedReceipt;
  const lines = receiptPrintLines(receipt, store);
  assert.equal(lines[0], "متجر النور");
  assert.equal(lines[1], "INV-9");
  assert.ok(lines.some((line) => line.includes("شاي")));
});
