import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

import { checkVerifier, createVerifier } from "@/lib/auth/offline-unlock";
import { canAccessPath, judgeSession, parsePosUser, type PosUser } from "@/lib/auth/pos-user";
import { DASHBOARD_ROUTES, resolveAppHref } from "@/lib/navigation/routes";
import { isOnline, reportConnectivity } from "@/lib/offline/connectivity";
import type { SyncItem } from "@/lib/offline/operations";
import { drainQueue } from "@/lib/offline/queue";
import { invalidateMirror, pulledTableIsStale } from "@/lib/offline/mirror";
import { parseCloudSnapshot, snapshotRpcUnavailable } from "@/lib/offline/pull-snapshot";
import { isMissingTable, isOptionalReadMiss, isTransient } from "@/lib/offline/remote";
import { DEFAULT_ENABLED_ROUTES, isPathEnabled } from "@/lib/settings/enabled-routes";
import { isConfirmedEmpty } from "@/lib/setup/access";
import { READ_TIMEOUT_MS, WRITE_TIMEOUT_MS, createGuardedFetch, timeoutFor, withinTime } from "@/lib/supabase/network";

const user = (id: string, extra: Partial<PosUser> = {}) => ({ ...parsePosUser({ id, username: id, role: "cashier" })!, ...extra });

test("a products pull that started before a local sale is stale", () => {
  const startedAt = Date.now();
  invalidateMirror(["products"]);
  assert.equal(pulledTableIsStale("products", startedAt), true);
  assert.equal(pulledTableIsStale("products", Date.now() + 60_000), false);
});

test("cloud snapshot aliases returns and debts and keeps archive keys", () => {
  const parsed = parseCloudSnapshot({
    ok: true,
    products: [{ id: "p1", name: "صابون", stock_qty: 4, sale_price: 2 }],
    returns: [{ id: "r1", total: 3 }],
    debts: [{ id: "c1", name: "عميل", balance: 10 }],
    store_settings: [{ id: true, name: "احمد لمواد التنظيف", currency: "LYD" }],
    sync_archive: [{ id: "job-1", payload: { idempotency_key: "sale-9" } }],
  });
  assert.equal(parsed.tables.products?.[0]?.id, "p1");
  assert.equal(parsed.tables.sale_refunds?.[0]?.id, "r1");
  assert.equal(parsed.tables.customers?.[0]?.id, "c1");
  assert.equal(parsed.settings?.name, "احمد لمواد التنظيف");
  assert.equal(parsed.archiveKeys.has("sale-9"), true);
  assert.equal(snapshotRpcUnavailable({ status: 400, error: { code: "42703" }, data: null }), true);
});

test("optional tables treat 404 and PGRST205 as a missing read", () => {
  assert.equal(isMissingTable({ status: 404, error: { code: "PGRST205" } }), true);
  assert.equal(isOptionalReadMiss("sale_refunds", { status: 404, error: { code: "PGRST205" } }), true);
  assert.equal(isOptionalReadMiss("sale_refund_items", { status: 404, error: null }), true);
  assert.equal(isOptionalReadMiss("document_store_snapshots", { status: 404, error: { code: "PGRST205" } }), true);
  assert.equal(isOptionalReadMiss("sales", { status: 404, error: { code: "PGRST205" } }), false);
  assert.equal(isOptionalReadMiss("sale_refunds", { status: 400, error: { code: "22P02" } }), false);
});

test("only a definite answer revokes a session", () => {
  assert.equal(judgeSession([user("a")], "a").status, "active");
  assert.equal(judgeSession([user("a", { is_active: false })], "a").status, "revoked");
  assert.equal(judgeSession([user("admin", { username: "" })], "a").status, "revoked");
  assert.equal(judgeSession([], "a").status, "unknown");
  assert.equal(isConfirmedEmpty({ hasUsers: false, setupCompleted: null }), false);
  assert.equal(isConfirmedEmpty({ hasUsers: false, setupCompleted: false }), true);
});

test("in-app routes resolve aliases and keep permissions", () => {
  for (const route of DASHBOARD_ROUTES) {
    assert.ok(resolveAppHref(route), route);
  }
  assert.deepEqual(resolveAppHref("/devices"), { pathname: "/settings", search: "?tab=devices" });
  assert.deepEqual(resolveAppHref("/products/?q=1"), { pathname: "/products", search: "?q=1" });
  for (const href of ["/login", "//evil.example", "https://evil.example/pos", "/constructor"]) {
    assert.equal(resolveAppHref(href), null);
  }
  const cashier = user("a");
  cashier.permissions = { ...cashier.permissions, expenses: false };
  assert.equal(canAccessPath(cashier, "/shifts"), false);
  assert.equal(canAccessPath(cashier, "/hardware"), false);
  assert.equal(isPathEnabled("/shifts", { ...DEFAULT_ENABLED_ROUTES, "/expenses": false }), false);
});

test("requests get deadlines and stop at once while offline", async () => {
  assert.equal(timeoutFor("app", "https://db/rest/v1/products", "GET"), READ_TIMEOUT_MS);
  assert.equal(timeoutFor("app", "https://db/rest/v1/rpc/list_pos_users", "POST"), READ_TIMEOUT_MS);
  assert.equal(timeoutFor("app", "https://db/rest/v1/products", "POST"), WRITE_TIMEOUT_MS);

  const scope = globalThis as { window?: unknown };
  scope.window = new EventTarget();
  try {
    let calls = 0;
    let mode: "ok" | "fail" | "hang" = "ok";
    const guarded = createGuardedFetch("app", async () => {
      calls += 1;
      if (mode === "fail") throw new TypeError("Failed to fetch");
      if (mode === "hang") return new Promise<Response>(() => undefined);
      return new Response("[1]", { status: 200 });
    });
    assert.deepEqual(await (await guarded("https://db/rest/v1/products")).json(), [1]);

    mode = "hang";
    const hanging = guarded("https://db/rest/v1/products");
    reportConnectivity(false);
    await assert.rejects(hanging, { name: "AbortError" });

    const before = calls;
    await assert.rejects(guarded("https://db/rest/v1/products", { method: "POST" }), (error: Error) =>
      isTransient({ data: null, status: 0, error: { message: `${error.name}: ${error.message}` } }),
    );
    assert.equal(calls, before);

    reportConnectivity(true);
    mode = "fail";
    await assert.rejects(guarded("https://db/rest/v1/products"));
    assert.equal(isOnline(), false);

    reportConnectivity(true);
    mode = "hang";
    await assert.rejects(guarded("https://db/rest/v1/products", { signal: AbortSignal.abort() }), { name: "AbortError" });
    assert.equal(isOnline(), true);
  } finally {
    delete scope.window;
    reportConnectivity(true);
  }
  assert.equal(await withinTime(new Promise<number>(() => undefined), 5, null), null);
  assert.equal(await withinTime(Promise.resolve(3), 50, null), 3);
});

test("the queue stops before sending once the connection is gone", async () => {
  const item = { id: "1", seq: 1, kind: "category_create", status: "pending", attempts: 0, creates: [], refs: [], effects: [] } as unknown as SyncItem;
  let sent = 0;
  const result = await drainQueue([item], {
    send: async () => {
      sent += 1;
      return { status: "synced" };
    },
    save: async () => undefined,
    allowed: () => true,
    offline: () => true,
    wait: async () => undefined,
    now: () => "",
  });
  assert.deepEqual(result, { synced: 0, interrupted: true });
  assert.equal(sent, 0);
});

test("offline unlock checks the password and limits attempts", async () => {
  let verifier = await createVerifier("a", "1234", 1000);
  assert.equal((await checkVerifier(verifier, "a", "1234")).result, "ok");
  assert.equal((await checkVerifier(verifier, "b", "1234")).result, "unavailable");
  assert.equal((await checkVerifier(null, "a", "1234")).result, "unavailable");
  for (let i = 0; i < 5; i += 1) {
    verifier = (await checkVerifier(verifier, "a", "0000", 1000)).next!;
  }
  assert.equal((await checkVerifier(verifier, "a", "1234", 2000)).result, "blocked");
  assert.equal((await checkVerifier(verifier, "a", "1234", 100_000)).result, "ok");
});

function worker() {
  const origin = "https://pos.example";
  const stores = new Map<string, Map<string, Response>>();
  const handlers = new Map<string, (event: unknown) => void>();
  const state = { online: true };
  const keyOf = (input: string | { url: string }) => new URL(typeof input === "string" ? input : input.url, origin).href;
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      match: async (input: string) => store.get(keyOf(input))?.clone(),
      put: async (input: string, response: Response) => void store.set(keyOf(input), response),
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (input: string) => store.delete(keyOf(input)),
    };
  };
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL, Response, AbortSignal, console: { warn() {} },
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms).unref(),
    self: {
      location: { href: `${origin}/sw.js?instance=shop`, origin },
      skipWaiting: async () => undefined,
      clients: { claim: async () => undefined },
      addEventListener: (type: string, handler: (event: unknown) => void) => handlers.set(type, handler),
    },
    caches: { open, keys: async () => [...stores.keys()], delete: async (name: string) => stores.delete(name) },
    fetch: async (input: string | { url: string }) => {
      if (!state.online) throw new TypeError("Failed to fetch");
      const path = new URL(keyOf(input)).pathname;
      if (path.endsWith("a.js")) return new Response('load("static/chunks/b.js")');
      if (path.endsWith(".js")) return new Response("1");
      return new Response(`<html><script src="/_next/static/chunks/a.js"></script>${path}</html>`, { headers: { "content-type": "text/html" } });
    },
  });
  const dispatch = async (type: string, extra: object = {}) => {
    const waits: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    handlers.get(type)?.({ ...extra, waitUntil: (w: Promise<unknown>) => waits.push(w), respondWith: (r: Promise<Response>) => (answer = r) });
    const response = await answer;
    await Promise.all(waits);
    return response;
  };
  const go = (path: string) => dispatch("fetch", { request: { url: origin + path, method: "GET", mode: "navigate", headers: new Headers() } });
  return { stores, state, dispatch, go, open };
}

test("the service worker caches routes and nested chunks and answers offline", async () => {
  const sw = worker();
  await sw.dispatch("install");
  const shell = sw.stores.get("shop:manzuma-shell-v5")!;
  for (const route of ["/", "/pos", "/shifts", "/products", "/settings", "/reports"]) {
    assert.ok(shell.has(`https://pos.example${route}`), route);
  }
  assert.ok(sw.stores.get("shop:manzuma-static-v5")!.has("https://pos.example/_next/static/chunks/b.js"));

  sw.state.online = false;
  assert.match(await (await sw.go("/reports"))!.text(), /\/reports/);
  shell.delete("https://pos.example/sales");
  const borrowed = (await sw.go("/sales"))!;
  assert.equal(borrowed.status, 200);
  assert.match(await borrowed.text(), /\/pos/);
  assert.equal((await sw.go("/hardware"))!.headers.get("location"), "https://pos.example/settings?tab=devices");

  shell.clear();
  assert.match(await (await sw.go("/pos"))!.text(), /<h1>/);
});
