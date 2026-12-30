import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_CASHIER_PERMISSIONS,
  canAccessPath,
  decodePosSession,
  homePathFor,
  parsePosUser,
  validatePassword,
  validateUsername,
} from "@/lib/auth/pos-user";
import { DEFAULT_ENABLED_ROUTES } from "@/lib/settings/enabled-routes";

import { resolveSetupAccess } from "./access";
import { normalizeStoreOptions, withOptionAliases } from "@/lib/settings/options";

import { resolveSetupCompleted, resolveUntrackedSetup } from "./state";
import { isResetConfirmed, validateAdminSetup, validateStoreSetup } from "./validation";

const store = {
  category: "grocery",
  custom_activity: "",
  store_name: "متجر النور",
  phone: "٠٩١٠٠٠٠٠٠٠",
  address: "",
  currency_code: "LYD",
};

test("store setup normalizes input and requires a custom activity for other", () => {
  const result = validateStoreSetup(store);
  assert.ok(result.ok);
  assert.equal(result.values.phone, "0910000000");
  assert.equal(result.values.address, null);

  assert.equal(validateStoreSetup({ ...store, category: "other" }).ok, false);
  const custom = validateStoreSetup({ ...store, category: "other", custom_activity: " مكتبة " });
  assert.ok(custom.ok);
  assert.equal(custom.values.business_activity, "مكتبة");

  const invalid = validateStoreSetup({ ...store, store_name: " ", phone: "abc", currency_code: "XXX" });
  assert.ok(!invalid.ok);
  assert.deepEqual(Object.keys(invalid.errors).sort(), ["currency_code", "phone", "store_name"]);
});

test("admin setup accepts a username only and checks confirmation", () => {
  const valid = { full_name: " أحمد ", username: "Owner", password: "secret123", confirm_password: "secret123" };
  const result = validateAdminSetup(valid);
  assert.ok(result.ok);
  assert.deepEqual(result.values, { full_name: "أحمد", username: "owner", password: "secret123" });

  for (const patch of [
    { full_name: " " },
    { username: "" },
    { username: "owner@example.com" },
    { password: "a1", confirm_password: "a1" },
    { confirm_password: "other123" },
  ]) {
    assert.equal(validateAdminSetup({ ...valid, ...patch }).ok, false);
  }
});

test("reset needs the exact confirmation word", () => {
  assert.equal(isResetConfirmed(" تصفير "), true);
  assert.equal(isResetConfirmed("reset"), false);
  assert.equal(isResetConfirmed(undefined), false);
});

test("setup access protects an existing admin", () => {
  const access = (hasAdmin: boolean, completed: boolean, actorRole: "admin" | "cashier" | null) =>
    resolveSetupAccess({ hasAdmin, completed, actorRole });

  assert.equal(access(false, false, null), "create");
  assert.equal(access(false, true, "cashier"), "create");
  assert.equal(access(true, true, null), "done");
  assert.equal(access(true, false, null), "signin");
  assert.equal(access(true, false, "cashier"), "forbidden");
  assert.equal(access(true, false, "admin"), "resume");
});

test("username and password limits", () => {
  assert.equal(validateUsername("ab"), null);
  assert.equal(validateUsername("سالم_1"), null);
  assert.ok(validateUsername("a"));
  assert.ok(validateUsername("a".repeat(33)));
  assert.ok(validateUsername("two words"));
  assert.ok(validatePassword("123"));
  assert.equal(validatePassword("1234"), null);
  assert.ok(validatePassword("x".repeat(73)));
});

test("stored sessions are validated and permissions gate routes", () => {
  assert.equal(decodePosSession("%7Bbroken"), null);
  assert.equal(decodePosSession(JSON.stringify({ user: { id: 5 } })), null);

  const user = parsePosUser({ id: "u1", username: "sara", role: "owner", permissions: { pos: false } });
  assert.ok(user);
  assert.equal(user.role, "cashier");
  assert.deepEqual(user.permissions, { ...DEFAULT_CASHIER_PERMISSIONS, pos: false });

  const raw = encodeURIComponent(JSON.stringify({ user, token: "bad token\r\n", signed_in_at: "t" }));
  assert.deepEqual(decodePosSession(raw), { user, token: null, signed_in_at: "t" });

  assert.equal(canAccessPath(user, "/pos"), false);
  assert.equal(canAccessPath(user, "/sales/1"), true);
  assert.equal(canAccessPath(user, "/settings"), false);
  assert.equal(canAccessPath(user, "/reports"), false);
  assert.equal(canAccessPath({ role: "admin" }, "/reports"), true);
  assert.equal(homePathFor(user, DEFAULT_ENABLED_ROUTES), "/");
  assert.equal(homePathFor({ role: "cashier" }, DEFAULT_ENABLED_ROUTES), "/pos");
});

test("the database setup flag wins over the local fallback", () => {
  assert.equal(resolveSetupCompleted(false, true), false);
  assert.equal(resolveSetupCompleted(true, false), true);
  assert.equal(resolveSetupCompleted(undefined, false), false);
  assert.equal(resolveSetupCompleted(undefined, null), true);
});

test("a pending flag without setup functions is settled on the device", () => {
  assert.equal(resolveUntrackedSetup(false, null), false);
  assert.equal(resolveUntrackedSetup(false, false), false);
  assert.equal(resolveUntrackedSetup(false, true), true);
  assert.equal(resolveUntrackedSetup(true, false), true);
  assert.equal(resolveUntrackedSetup(undefined, null), true);
});

test("settings columns stored under other names are understood", () => {
  const options = normalizeStoreOptions(
    withOptionAliases({ business_category: "ملابس", rounding_mode: "0.5", show_barcode_on_receipt: true }),
  );
  assert.equal(options.business_activity, "ملابس");
  assert.equal(options.rounding_rule, "nearest_0_5");
  assert.equal(options.show_sku_on_receipt, true);
  assert.equal(withOptionAliases({ rounding_rule: "none", rounding_mode: "1" }).rounding_rule, "none");
});
