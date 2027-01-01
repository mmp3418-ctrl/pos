import assert from "node:assert/strict";
import test from "node:test";

import { instanceKey, instanceScoped } from "../instance";
import { OUTBOX_STORAGE_KEY, toOutboxRecord } from "./outbox";
import type { SyncItem } from "./operations";

test("outbox replica stays scoped to this instance", () => {
  assert.equal(OUTBOX_STORAGE_KEY, instanceScoped("manzuma.outbox.v1"));
  assert.ok(OUTBOX_STORAGE_KEY.startsWith(`${instanceKey}:`));
});

test("outbox records keep the durable sync fields", () => {
  const item = {
    id: "sale-1",
    kind: "sale_complete",
    payload: { id: "sale-1", shift_id: "s1", items: [{ product_id: "p1", qty: 1, unit_price: "10" }], paid_amount: "10", payment_method: "cash" },
    idempotency_key: "sale-1",
    attempts: 2,
    created_at: "2027-01-01T10:00:00.000Z",
    status: "pending",
    error: null,
  } as SyncItem;
  const row = toOutboxRecord(item);
  assert.equal(row.idempotency_key, "sale-1");
  assert.equal(row.entity, "sales");
  assert.equal(row.op, "create_sale_atomic");
  assert.equal(row.attempts, 2);
  assert.equal(row.updated_at, "2027-01-01T10:00:00.000Z");
  assert.equal(row.payload, item.payload);
});
