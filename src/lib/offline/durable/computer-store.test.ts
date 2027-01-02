import assert from "node:assert/strict";
import test from "node:test";

import { instanceKey, instanceScoped } from "../../instance";
import { COMPUTER_STORE_KEY, keepLocalSnapshot, parseComputerSnapshot } from "./computer-store";

test("computer snapshot stays scoped to this instance", () => {
  assert.equal(COMPUTER_STORE_KEY, instanceScoped("manzuma.computer.v1"));
  assert.ok(COMPUTER_STORE_KEY.startsWith(`${instanceKey}:`));
});

test("an empty remote copy does not erase a saved store name or local rows", () => {
  const local = parseComputerSnapshot({
    storeName: "متجر النور",
    products: [{ id: "p1" }],
    pinnedProductIds: ["p1"],
    sessionUser: { id: "u1" },
    outbox: [{ id: "q1" }],
  });
  const kept = keepLocalSnapshot(local, {
    storeName: "",
    products: [],
    pinnedProductIds: [],
    sessionUser: null,
    outbox: [],
  });
  assert.equal(kept.storeName, "متجر النور");
  assert.equal(kept.products.length, 1);
  assert.deepEqual(kept.pinnedProductIds, ["p1"]);
  assert.deepEqual(kept.sessionUser, { id: "u1" });
  assert.equal(kept.outbox.length, 1);
});

test("a confirmed local reset may empty operational lists", () => {
  const local = parseComputerSnapshot({
    storeName: "متجر النور",
    products: [{ id: "p1" }],
    sales: [{ id: "s1" }],
    outbox: [{ id: "q1" }],
    sessionUser: { id: "u1" },
    saved_at: "2027-01-02T00:00:00.000Z",
  });
  const cleared = keepLocalSnapshot(local, {
    products: [],
    sales: [],
    outbox: [],
    sessionUser: { id: "u1" },
    saved_at: "2027-01-02T01:00:00.000Z",
    cleared_at: "2027-01-02T01:00:00.000Z",
  });
  assert.equal(cleared.products.length, 0);
  assert.equal(cleared.sales.length, 0);
  assert.equal(cleared.outbox.length, 0);
  assert.deepEqual(cleared.sessionUser, { id: "u1" });
  assert.equal(cleared.storeName, "متجر النور");
});
