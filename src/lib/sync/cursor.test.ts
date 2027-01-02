import assert from "node:assert/strict";
import test from "node:test";

import { shouldWipeMissing } from "./cursor.ts";
import { syncChipLabel } from "./status.ts";

test("incremental pulls never wipe local rows", () => {
  assert.equal(shouldWipeMissing(true, false), false);
  assert.equal(shouldWipeMissing(false, true), false);
  assert.equal(shouldWipeMissing(false, false), true);
});

test("sync chip stays local or syncing and never says there is no internet", () => {
  assert.deepEqual(syncChipLabel(false, 0, false), { label: "وضع محلي", tone: "local" });
  assert.deepEqual(syncChipLabel(true, 2, false), { label: "جاري المزامنة", tone: "syncing" });
  assert.equal(syncChipLabel(true, 0, false), null);
});
