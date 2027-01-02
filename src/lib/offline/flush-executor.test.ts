import assert from "node:assert/strict";
import test from "node:test";

import { isSchemaOutcome, isSchemaRpcError, markFailed, parseBatchOutcomes, productSyncFields } from "./flush-executor";
import type { SyncItem } from "./operations";

test("schema and RPC errors are treated as a single-job failure", () => {
  assert.equal(isSchemaRpcError({ status: 404, error: { code: "PGRST202" } }), true);
  assert.equal(isSchemaRpcError({ status: 400, error: { code: "PGRST204" } }), true);
  assert.equal(isSchemaRpcError({ status: 400, error: { code: "22P02", message: "invalid input" } }), false);
  assert.equal(isSchemaRpcError({ status: 503, error: { code: "57014" } }), false);
  assert.equal(isSchemaOutcome({ status: "retry", error: "دوال المزامنة غير متاحة مؤقتًا في الخادم. ستتم إعادة المحاولة تلقائيًا." }), true);
  assert.equal(isSchemaOutcome({ status: "retry", error: "تعذر الوصول إلى الخادم. ستتم إعادة المحاولة تلقائيًا." }), false);
  assert.equal(isSchemaOutcome({ status: "failed", error: "PGRST204 column missing" }), true);
  assert.equal(isSchemaRpcError({ status: 400, error: { message: "Bad Request" } }), false);
  assert.equal(isSchemaRpcError({ status: 400, error: { message: "Could not find the function public.sync_operation" } }), true);
});

test("batch answers with ok archived or replay are synced", () => {
  const outcomes = parseBatchOutcomes([
    { id: "sale-1", ok: true, archived: true, result: { sale_id: "sale-1" } },
    { id: "sale-2", ok: true, replay: true },
    { id: "prod-1", archived: true },
    { id: "sale-3", ok: false, error: "رفض" },
  ]);
  assert.equal(outcomes?.get("sale-1")?.status, "synced");
  assert.equal(outcomes?.get("sale-2")?.status, "synced");
  assert.equal(outcomes?.get("prod-1")?.status, "synced");
  assert.equal(outcomes?.get("sale-3")?.status, "failed");
  const nested = parseBatchOutcomes(JSON.stringify([{ idempotency_key: "sale-9", result: { ok: true, archived: true } }]), [{ id: "sale-9", idempotency_key: "sale-9" } as SyncItem]);
  assert.equal(nested?.get("sale-9")?.status, "synced");
  const archived = parseBatchOutcomes([{ id: "sale-4", archived: true }]);
  assert.equal(archived?.get("sale-4")?.status, "synced");
  const live = parseBatchOutcomes(
    { ok: true, results: [{ ok: true, idempotencyKey: "sale-5" }] },
    [{ id: "sale-5", idempotency_key: "sale-5" } as SyncItem],
  );
  assert.equal(live?.get("sale-5")?.status, "synced");
});

test("a new product flush keeps the entered opening quantity", () => {
  const fields = productSyncFields({
    id: "p2",
    kind: "product_create",
    payload: { id: "p2", fields: { name: "قهوة", sale_price: "5" }, opening_stock: "12,5" },
  } as SyncItem);
  assert.equal(fields.name, "قهوة");
  assert.equal(fields.stock_qty, "12.500");
  assert.equal(fields.stock, "12.500");
  assert.equal(fields.quantity, "12.500");
});

test("an edited product flush keeps the new name and quantity", () => {
  const fields = productSyncFields({
    id: "p2",
    kind: "product_update",
    payload: { id: "p2", fields: { name: "بن مطحون", stock_qty: "8", stock: "8", quantity: "8" } },
  } as SyncItem);
  assert.equal(fields.name, "بن مطحون");
  assert.equal(fields.stock_qty, "8.000");
  assert.equal(fields.quantity, "8.000");
});

test("a failed job keeps lastError and failedAt", () => {
  const item = { id: "sale-1", status: "pending", error: null } as SyncItem;
  const failed = markFailed(item, "يلزم تحديث قاعدة البيانات.", "2027-01-01T21:00:00.000Z");
  assert.equal(failed.status, "failed");
  assert.equal(failed.lastError, "يلزم تحديث قاعدة البيانات.");
  assert.equal(failed.failedAt, "2027-01-01T21:00:00.000Z");
});
