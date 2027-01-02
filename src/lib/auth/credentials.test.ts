import assert from "node:assert/strict";
import test from "node:test";

import { hashCredential, normalizeUsername, validatePassword, validateUsername } from "./credentials.ts";

test("username rules reject empty and illegal values", () => {
  assert.ok(validateUsername(""));
  assert.ok(validateUsername("أ"));
  assert.equal(validateUsername("admin"), null);
});

test("password rules require a non-empty secret without echoing it", () => {
  const error = validatePassword("12");
  assert.ok(error);
  assert.equal(error?.includes("12"), false);
  assert.equal(validatePassword("123456"), null);
});

test("credential hash is not reversible plaintext", async () => {
  const username = "admin";
  const secret = "123456";
  const digest = await hashCredential(username, secret);
  assert.equal(digest.length, 64);
  assert.match(digest, /^[a-f0-9]+$/);
  assert.notEqual(digest, secret);
  assert.notEqual(digest, username);
  assert.equal(digest, await hashCredential("Admin", secret));
  assert.notEqual(digest, await hashCredential(username, `${secret}x`));
});

test("usernames are normalized before compare", () => {
  assert.equal(normalizeUsername(" Admin "), "admin");
});
