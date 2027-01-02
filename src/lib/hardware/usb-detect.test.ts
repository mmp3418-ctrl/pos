import assert from "node:assert/strict";
import test from "node:test";

import { ingestScanKey, emptyScanBuffer, isEditableTarget } from "./scanner-capture.ts";
import { isH600Device, isH600Label } from "./usb-detect.ts";

test("recognizes H600 scanning platform labels", () => {
  assert.equal(isH600Label("2D Scanning Platform MODEL: H600"), true);
  assert.equal(isH600Label("H600"), true);
  assert.equal(isH600Device({ name: "USB Input", productName: "2D Scanning Platform", raw: "" }), true);
  assert.equal(isH600Label("Xprinter XP-246B"), false);
});

test("rapid HID burst with Enter emits a barcode", () => {
  let buffer = emptyScanBuffer();
  const chars = ["1", "2", "3", "4", "5", "6"];
  let now = 1_000;
  for (const key of chars) {
    const next = ingestScanKey(buffer, key, now, false);
    buffer = next.buffer;
    now += 20;
  }
  const done = ingestScanKey(buffer, "Enter", now, false);
  assert.equal(done.emit, "123456");
  assert.equal(done.consume, true);
});

test("slow typing inside an input is not treated as a scan", () => {
  let buffer = emptyScanBuffer();
  let now = 1_000;
  buffer = ingestScanKey(buffer, "s", now, true).buffer;
  now += 200;
  buffer = ingestScanKey(buffer, "o", now, true).buffer;
  now += 200;
  const done = ingestScanKey(buffer, "Enter", now, true);
  assert.equal(done.emit, undefined);
  assert.equal(isEditableTarget({ tagName: "INPUT" }), true);
});

test("prefixed burst inside an input still emits a scan", () => {
  let buffer = emptyScanBuffer();
  let now = 2_000;
  for (const key of ["*", "8", "9", "0", "1"]) {
    buffer = ingestScanKey(buffer, key, now, true).buffer;
    now += 15;
  }
  const done = ingestScanKey(buffer, "Enter", now, true);
  assert.equal(done.emit, "8901");
  assert.equal(done.consume, true);
});
