import assert from "node:assert/strict";
import test from "node:test";

import { financeTotals, remainingReturnable } from "./metrics.ts";

test("partial returns cannot exceed remaining sold quantity", () => {
  assert.equal(remainingReturnable(5000, 2000), 3000);
  assert.equal(remainingReturnable(2000, 2000), 0);
  assert.equal(remainingReturnable(2000, 4000), 0);
});

test("net profit uses integer money and subtracts returns, wholesale, and expenses", () => {
  const totals = financeTotals(
    [
      {
        id: "s1",
        idempotency_key: "s1",
        invoice_number: "1",
        created_at: "2026-01-02T10:00:00.000Z",
        payment_method: "cash",
        items: [{ product_id: "p1", name: "صابون", unit_price_minor: 1500, qty_milli: 2000, wholesale_price_minor: 1000 }],
        subtotal_minor: 3000,
        total_minor: 3000,
        paid_minor: 3000,
        split: null,
        sync_status: "synced",
        last_error: null,
      },
    ],
    [
      {
        id: "r1",
        idempotency_key: "r1",
        sale_id: "s1",
        invoice_number: "1",
        created_at: "2026-01-02T11:00:00.000Z",
        items: [{ product_id: "p1", name: "صابون", unit_price_minor: 1500, qty_milli: 1000, wholesale_price_minor: 1000 }],
        total_minor: 1500,
        sync_status: "synced",
        last_error: null,
      },
    ],
    [
      {
        id: "e1",
        idempotency_key: "e1",
        title: "كهرباء",
        category: "فواتير",
        amount_minor: 200,
        occurred_on: "2026-01-02",
        notes: "",
        created_at: "2026-01-02T12:00:00.000Z",
        sync_status: "synced",
        last_error: null,
      },
    ],
    new Map(),
  );
  assert.equal(totals.sales_minor, 3000);
  assert.equal(totals.returns_minor, 1500);
  assert.equal(totals.wholesale_minor, 1000);
  assert.equal(totals.expenses_minor, 200);
  assert.equal(totals.profit_minor, 300);
});
