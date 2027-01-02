import assert from "node:assert/strict";
import test from "node:test";

import {
  encodeEscPos,
  finalizeReceipt,
  paperWidthCss,
  receiptDiscountMinor,
} from "./receipt-encode.ts";
import type { ReceiptFields } from "./receipt-encode.ts";

function fields(overrides: Partial<ReceiptFields> = {}): ReceiptFields {
  return {
    store_name: "محل احمد لمواد التنظيف",
    phone: "0910000000",
    address: "طرابلس",
    tax_number: "123",
    currency: "LYD",
    header_text: "ترويسة الفاتورة",
    footer_text: "شكراً لزيارتكم",
    show_tax: true,
    show_wholesale_note: true,
    paper_width: "80mm",
    invoice_number: "12",
    created_at: "2 يناير 2027",
    payment_label: "نقداً",
    items: [
      {
        name: "صابون",
        qty: "2",
        unit: "1.500 د.ل",
        total: "3.000 د.ل",
        wholesale: "1.000 د.ل",
      },
    ],
    subtotal: "3.000 د.ل",
    discount: "0.500 د.ل",
    tax: "0.000 د.ل",
    total: "2.500 د.ل",
    discount_minor: 500,
    ...overrides,
  };
}

test("receipt payload uses store settings and sale totals", () => {
  const receipt = finalizeReceipt(fields());
  assert.equal(receipt.store_name, "محل احمد لمواد التنظيف");
  assert.equal(receipt.paper_width, "80mm");
  assert.match(receipt.text, /فاتورة 12/);
  assert.match(receipt.text, /صابون/);
  assert.match(receipt.text, /الخصم/);
  assert.match(receipt.text, /الضريبة/);
  assert.match(receipt.text, /جملة/);
  assert.match(receipt.html, /محل احمد لمواد التنظيف/);
  assert.match(receipt.html, /ترويسة الفاتورة/);
  assert.equal(receipt.discount_minor, 500);
});

test("html escapes untrusted product names", () => {
  const receipt = finalizeReceipt(
    fields({
      items: [{ name: `<img src=x>`, qty: "1", unit: "1.000 د.ل", total: "1.000 د.ل" }],
      discount_minor: 0,
    }),
  );
  assert.equal(receipt.html.includes("<img src=x>"), false);
  assert.match(receipt.html, /&lt;img src=x&gt;/);
});

test("paper width, discount, and escpos stay printable", () => {
  assert.equal(paperWidthCss("58mm"), "48mm");
  assert.equal(paperWidthCss("A4"), "190mm");
  assert.equal(receiptDiscountMinor(3000, 2500), 500);
  assert.equal(receiptDiscountMinor(1000, 1500), 0);
  const bytes = encodeEscPos("اختبار");
  assert.ok(bytes.length > 10);
  assert.equal(bytes[0], 0x1b);
  const narrow = finalizeReceipt(fields({ paper_width: "58mm", show_tax: false, discount_minor: 0 }));
  assert.match(narrow.html, /58mm/);
  assert.equal(narrow.text.includes("الضريبة"), false);
  assert.equal(narrow.text.includes("الخصم"), false);
});
