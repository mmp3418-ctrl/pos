import assert from "node:assert/strict";
import test from "node:test";

import { isLocalNewer, isUnsynced, mergeRemoteRecords } from "./merge-list.ts";

test("keeps unsynced local rows when remote is empty and wipe is off", () => {
  const local = [
    { id: "a", sync_status: "pending" as const },
    { id: "b", sync_status: "synced" as const },
  ];
  const merged = mergeRemoteRecords(local, [], false);
  assert.deepEqual(
    merged.map((row) => row.id).sort(),
    ["a", "b"],
  );
});

test("empty remote wipe drops every local row when outbox is empty", () => {
  const local = [
    { id: "a", sync_status: "pending" as const },
    { id: "b", sync_status: "synced" as const },
  ];
  const merged = mergeRemoteRecords(local, [], true);
  assert.deepEqual(merged, []);
});

test("pending local wins only while wipe is off because an outbox item still exists", () => {
  const local = [
    { id: "a", sync_status: "pending" as const, title: "local" },
    { id: "b", sync_status: "synced" as const, title: "old" },
  ];
  const remote = [
    { id: "a", sync_status: "synced" as const, title: "cloud" },
    { id: "b", sync_status: "synced" as const, title: "new" },
  ];
  const kept = mergeRemoteRecords(local, remote, false);
  const wiped = mergeRemoteRecords(local, remote, true);
  assert.equal(Object.fromEntries(kept.map((row) => [row.id, row])).a.title, "local");
  assert.equal(Object.fromEntries(wiped.map((row) => [row.id, row])).a.title, "cloud");
  assert.equal(Object.fromEntries(wiped.map((row) => [row.id, row])).b.title, "new");
});

test("timestamp guard treats later ISO local as newer", () => {
  assert.equal(isLocalNewer({ updated_at: "2027-01-02T10:00:00.000Z" }, { updated_at: "2027-01-02T09:00:00.000Z" }), true);
  assert.equal(isLocalNewer({ updated_at: "2027-01-02T08:00:00.000Z" }, { updated_at: "2027-01-02T09:00:00.000Z" }), false);
  assert.equal(isUnsynced({ id: "x", sync_status: "failed" }), true);
});
