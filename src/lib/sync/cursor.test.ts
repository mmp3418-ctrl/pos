import assert from "node:assert/strict";
import test from "node:test";

import { overlapIso, shouldWipeMissing, SYNC_OVERLAP_MS } from "./cursor.ts";
import { syncChipLabel } from "./status.ts";

test("incremental pulls never wipe local rows", () => {
  assert.equal(shouldWipeMissing(true, false), false);
  assert.equal(shouldWipeMissing(false, true), false);
  assert.equal(shouldWipeMissing(false, false), true);
});

test("sync overlap window is two minutes", () => {
  assert.equal(SYNC_OVERLAP_MS, 120_000);
  assert.equal(overlapIso("2027-01-02T12:00:00.000Z"), "2027-01-02T11:58:00.000Z");
});

test("sync chip stays local, syncing, or connected and never says there is no internet", () => {
  assert.deepEqual(syncChipLabel(false, 0, false), { label: "محلي", tone: "local" });
  assert.deepEqual(syncChipLabel(true, 2, false), { label: "جاري المزامنة", tone: "syncing" });
  assert.deepEqual(syncChipLabel(true, 0, false), { label: "متصل", tone: "online" });
  assert.equal(JSON.stringify(syncChipLabel(false, 0, false)).includes("إنترنت"), false);
});
