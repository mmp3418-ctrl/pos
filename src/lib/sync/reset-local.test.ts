import assert from "node:assert/strict";
import test from "node:test";

import { shouldApplyAuthoritativeEmpty, shouldWipeForEmptyRemote } from "./merge-list.ts";
import { bumpSequence, formatDocumentNumber, parseSequences } from "../pos/sequence.ts";

test("authoritative empty requires every operational table to be zero", () => {
  assert.equal(
    shouldApplyAuthoritativeEmpty({
      products: 0,
      sales: 0,
      held_invoices: 0,
      returns: 0,
      expenses: 0,
    }),
    true,
  );
  assert.equal(
    shouldApplyAuthoritativeEmpty({
      products: 1,
      sales: 0,
      held_invoices: 0,
      returns: 0,
      expenses: 0,
    }),
    false,
  );
  assert.equal(shouldApplyAuthoritativeEmpty(null), false);
});

test("empty remote wipes stale outbox once, then keeps new local work", () => {
  assert.equal(shouldWipeForEmptyRemote(true, 3, false), true);
  assert.equal(shouldWipeForEmptyRemote(true, 1, true), false);
  assert.equal(shouldWipeForEmptyRemote(true, 0, true), true);
  assert.equal(shouldWipeForEmptyRemote(false, 0, false), false);
});

test("document sequences start at 1 and format as plain numbers", () => {
  assert.deepEqual(parseSequences(null), { invoice: 1, returnDoc: 1 });
  assert.deepEqual(bumpSequence(1), { used: 1, next: 2 });
  assert.deepEqual(bumpSequence(0), { used: 1, next: 2 });
  assert.equal(formatDocumentNumber(1), "1");
});
