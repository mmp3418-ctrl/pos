import assert from "node:assert/strict";
import test from "node:test";

import { dropOutbox, opKeyFor, shouldReplay, sortOutbox, upsertOutbox, type OutboxOp } from "./outbox-logic.ts";

function op(partial: Partial<OutboxOp> & Pick<OutboxOp, "op_key" | "kind">): OutboxOp {
  return {
    client_op_id: `cid-${partial.op_key}`,
    entity_id: "e1",
    table_name: "products",
    operation: "upsert",
    payload: null,
    device_id: "dev-1",
    created_at: "2027-01-02T00:00:00.000Z",
    attempts: 0,
    last_error: null,
    status: "pending",
    ...partial,
  };
}

test("later user edits replace the pending user op", () => {
  const first = op({ op_key: "user:u1", kind: "user", entity_id: "u1" });
  const next = op({ op_key: "user:u1", kind: "user", entity_id: "u1" });
  const queued = upsertOutbox(upsertOutbox([], first), next);
  assert.equal(queued.length, 1);
  assert.equal(queued[0]?.status, "pending");
});

test("the same sale op_key is never queued twice", () => {
  const first = op({ op_key: "sale:1", kind: "sale", created_at: "2027-01-02T00:00:00.000Z" });
  const again = op({ op_key: "sale:1", kind: "sale", created_at: "2027-01-02T00:01:00.000Z" });
  const merged = upsertOutbox([first], again);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.created_at, "2027-01-02T00:00:00.000Z");
});

test("latest product payload replaces the pending outbox row", () => {
  const first = op({ op_key: "product:p1", kind: "product", entity_id: "p1", client_op_id: "keep-me", payload: { barcode: "1" } });
  const next = op({ op_key: "product:p1", kind: "product", entity_id: "p1", payload: { barcode: "2" } });
  const merged = upsertOutbox([first], next);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.status, "pending");
  assert.equal(merged[0]?.payload?.barcode, "2");
  assert.equal(merged[0]?.client_op_id, "keep-me");
});

test("latest-wins product payloads merge sibling fields such as pin flags", () => {
  const first = op({
    op_key: "product:p1",
    kind: "product",
    entity_id: "p1",
    client_op_id: "keep-me",
    payload: { id: "p1", name: "صابون", barcode: "1" },
  });
  const next = op({ op_key: "product:p1", kind: "product", entity_id: "p1", payload: { id: "p1", is_pinned: true } });
  const merged = upsertOutbox([first], next);
  assert.equal(merged[0]?.payload?.name, "صابون");
  assert.equal(merged[0]?.payload?.barcode, "1");
  assert.equal(merged[0]?.payload?.is_pinned, true);
  assert.equal(merged[0]?.client_op_id, "keep-me");
});

test("outbox flushes oldest first and drops completed keys", () => {
  const later = op({ op_key: "sale:2", kind: "sale", created_at: "2027-01-02T00:02:00.000Z" });
  const earlier = op({ op_key: "sale:1", kind: "sale", created_at: "2027-01-02T00:01:00.000Z" });
  const ordered = sortOutbox([later, earlier]);
  assert.equal(ordered[0]?.op_key, "sale:1");
  assert.equal(dropOutbox(ordered, "sale:1")[0]?.op_key, "sale:2");
  assert.equal(shouldReplay(earlier), true);
  assert.equal(opKeyFor("settings", "x"), "settings:store");
});
