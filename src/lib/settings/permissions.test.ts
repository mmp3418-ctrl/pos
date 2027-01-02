import assert from "node:assert/strict";
import test from "node:test";

import { canAccessPage, defaultPermissionsForRole, firstAllowedHref, normalizePermissions } from "./permissions.ts";

test("admin role receives every page by default", () => {
  const pages = defaultPermissionsForRole("admin");
  assert.deepEqual(pages, ["pos", "products", "sales", "finance", "reports", "settings"]);
  assert.equal(canAccessPage(pages, "finance", "admin"), true);
});

test("cashier without explicit pages only reaches POS", () => {
  const pages = normalizePermissions(undefined, "cashier");
  assert.deepEqual(pages, ["pos"]);
  assert.equal(canAccessPage(pages, "reports", "cashier"), false);
  assert.equal(canAccessPage(pages, "pos", "cashier"), true);
  assert.equal(firstAllowedHref(pages, "cashier"), "/pos");
});

test("boolean permission objects keep only granted pages", () => {
  const pages = normalizePermissions({ pos: true, products: true, finance: false, settings: true }, "cashier");
  assert.deepEqual(pages, ["pos", "products", "settings"]);
  assert.equal(canAccessPage(pages, "sales", "cashier"), false);
});
