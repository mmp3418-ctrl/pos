import assert from "node:assert/strict";
import test from "node:test";

import { decimal, fixed, parseFixedNumber, roundDiv } from "@/lib/offline/amounts";
import { revertEffect } from "@/lib/offline/effects";
import { LocalQuery } from "@/lib/offline/local-query";
import { deriveRefunds, normalizeRow } from "@/lib/offline/normalize";
import { OperationRejected, planOperation, type Operation, type SyncItem } from "@/lib/offline/operations";
import { countQueue, drainQueue, rebase, withDependents, type Outcome } from "@/lib/offline/queue";
import { emptyTables, type Row, type Tables } from "@/lib/offline/tables";

const admin = { id: "u1", role: "admin" as const };
const cashier = { id: "u1", role: "cashier" as const };
const NOW = "2026-12-30T10:00:00.000Z";
let counter = 0;
const newId = () => `id-${++counter}`;

function seed(): Tables {
  const tables = emptyTables();
  const put = (table: keyof Tables, row: Row) => tables[table].set(row.id, normalizeRow(table, row));
  put("products", { id: "p1", name: "شاي", barcode: "111", sale_price: 10, cost_price: 6, stock_qty: 5 });
  put("shifts", { id: "s1", cashier_id: "u1", status: "open", opening_cash: 100, opened_at: NOW });
  put("customers", { id: "c1", name: "علي", balance: 50 });
  return tables;
}

function run(tables: Tables, operation: Operation, actor: typeof admin | typeof cashier = admin, id = newId()): SyncItem {
  const plan = planOperation(tables, operation, { id, actor, now: NOW, newId });
  return { ...operation, ...plan, id, seq: ++counter, actor_id: actor.id, status: "pending", attempts: 0, error: null, created_at: NOW } as SyncItem;
}

const sale = (id: string, qty: number, paid: string, extra: Record<string, unknown> = {}): Operation => ({
  kind: "sale_complete",
  payload: { id, shift_id: "s1", customer_id: null, discount: "0", paid_amount: paid, payment_method: "cash", items: [{ product_id: "p1", qty, unit_price: "10" }], store_snapshot: { store_name: "متجر" }, created_at: NOW, ...extra },
});
const stock = (tables: Tables) => fixed(tables.products.get("p1")?.stock_qty);
const rejects = (fn: () => unknown) => assert.throws(fn, OperationRejected);

test("amounts round half away from zero", () => {
  assert.equal(roundDiv(5, 10), 1);
  assert.equal(roundDiv(-5, 10), -1);
  assert.equal(decimal(fixed("12.5")), "12.500");
  assert.equal(parseFixedNumber("١٢,٥"), 12.5);
  assert.equal(decimal(fixed("١٢٫٥")), "12.500");
});

test("a sale deducts stock and records items and movements", () => {
  const tables = seed();
  const item = run(tables, sale("sale1", 2, "18", { discount: "2" }), admin, "sale1");
  assert.equal(stock(tables), 3000);
  assert.equal(tables.products.get("p1")?.stock, "3.000");
  assert.equal(tables.products.get("p1")?.quantity, "3.000");
  assert.equal(tables.sales.get("sale1")?.idempotency_key, "sale1");
  assert.equal(tables.sale_items.size, 1);
  assert.equal([...tables.stock_movements.values()][0].qty, "-2.000");
  [...item.effects].reverse().forEach((e) => revertEffect(tables, e));
  assert.equal(stock(tables), 5000);
  assert.equal(tables.sales.size, 0);
});

test("invalid sales are rejected", () => {
  rejects(() => run(seed(), sale("a", 0, "0")));
  rejects(() => run(seed(), sale("a", 6, "60")));
  rejects(() => run(seed(), sale("a", 1, "9")));
  rejects(() => run(seed(), sale("a", 1, "0", { discount: "11" })));
  rejects(() => run(seed(), sale("a", 1, "0", { items: [] })));
  rejects(() => run(seed(), sale("a", 1, "0", { payment_method: "credit" })));
  rejects(() => run(seed(), sale("a", 1, "8", { items: [{ product_id: "p1", qty: 1, unit_price: "8" }] }), cashier));
});

test("credit sales require a customer and increase the debt balance", () => {
  const tables = seed();
  run(tables, sale("credit1", 1, "0", { payment_method: "credit", customer_id: "c1" }), admin, "credit1");
  assert.equal(tables.sales.get("credit1")?.remaining_amount, "10.000");
  assert.equal(tables.sales.get("credit1")?.status, "issued");
  assert.equal(fixed(tables.customers.get("c1")?.balance), 60000);
});

test("purchases update cost with a weighted average", () => {
  const tables = seed();
  run(tables, {
    kind: "purchase_complete",
    payload: {
      supplier_id: null,
      paid_amount: "16",
      payment_method: "cash",
      items: [{ product_id: "p1", qty: "2", unit_cost: "8" }],
      created_at: NOW,
    },
  });
  assert.equal(tables.products.get("p1")?.stock_qty, "7.000");
  assert.equal(tables.products.get("p1")?.cost_price, "6.571");
});

test("products keep their sync id and enforce unique barcodes and admin rights", () => {
  const tables = seed();
  const create = (barcode: string): Operation => ({ kind: "product_create", payload: { id: "p2", fields: { name: "قهوة", barcode, sale_price: "5" }, opening_stock: "3" } });
  rejects(() => run(tables, create("111")));
  rejects(() => run(tables, create("222"), cashier));
  run(tables, create("222"));
  assert.equal(tables.products.get("p2")?.client_sync_id, "p2");
  assert.equal(tables.products.get("p2")?.stock_qty, "3.000");
  assert.equal(tables.products.get("p2")?.stock, "3.000");
  assert.equal(tables.products.get("p2")?.quantity, "3.000");
  assert.equal(tables.stock_movements.size, 1);
});

test("editing a product updates its name and quantity aliases", () => {
  const tables = seed();
  run(tables, { kind: "product_update", payload: { id: "p1", fields: { name: "شاي أحمر", stock_qty: "11", stock: "11", quantity: "11" } } });
  const product = tables.products.get("p1");
  assert.equal(product?.name, "شاي أحمر");
  assert.equal(product?.stock_qty, "11.000");
  assert.equal(product?.stock, "11.000");
  assert.equal(product?.quantity, "11.000");
});

test("product rows keep quantity aliases from stock or quantity columns", () => {
  const fromStock = normalizeRow("products", { id: "p9", name: "سكر", stock: "١٢,٥", sale_price: 2 });
  assert.equal(fromStock.stock_qty, "12.500");
  assert.equal(fromStock.quantity, "12.500");
  const fromQty = normalizeRow("products", { id: "p8", name: "شاي", quantity: "4.25", sale_price: 2 });
  assert.equal(fromQty.stock_qty, "4.250");
  assert.equal(fromQty.stock, "4.250");
  const fromAlias = normalizeRow("products", { id: "p7", name: "ملح", stock_qty: 0, quantity: 9, sale_price: 1 });
  assert.equal(fromAlias.stock_qty, "9.000");
});

test("shifts open once and close with expected cash", () => {
  const tables = seed();
  rejects(() => run(tables, { kind: "shift_open", payload: { id: "s2", user_id: "u1", opening_cash: "0", opened_at: NOW } }));
  run(tables, sale("sale1", 2, "20"));
  run(tables, { kind: "expense_create", payload: { id: "e1", shift_id: "s1", category: "نقل", amount: "5", notes: null, created_at: NOW } });
  const close: Operation = { kind: "shift_close", payload: { id: "s1", client_sync_id: "s1", user_id: "u1", opening_cash: "100", closing_cash: "110", closed_at: NOW, notes: null } };
  run(tables, close);
  assert.equal(tables.shifts.get("s1")?.expected_cash, "115.000");
  assert.equal(tables.shifts.get("s1")?.difference, "-5.000");
  rejects(() => run(tables, close));
  rejects(() => run(tables, sale("sale2", 1, "10")));
  run(tables, { kind: "shift_open", payload: { id: "s2", user_id: "u1", opening_cash: "0", opened_at: NOW } });
  assert.equal(tables.shifts.get("s2")?.client_sync_id, "s2");
});

test("refunds restore stock and cannot exceed what was sold", () => {
  const tables = seed();
  run(tables, sale("sale1", 3, "27", { discount: "3" }));
  const line = [...tables.sale_items.keys()][0];
  const refund = (qty: number): Operation => ({ kind: "sale_refund", payload: { sale_id: "sale1", items: [{ sale_item_id: line, qty }], notes: null } });
  run(tables, refund(1), admin, "r1");
  assert.equal(tables.sale_refunds.get("r1")?.total, "9.000");
  assert.equal(tables.sales.get("sale1")?.status, "partial_refund");
  rejects(() => run(tables, refund(3)));
  run(tables, refund(2), admin, "r2");
  assert.equal(tables.sale_refunds.get("r2")?.total, "18.000");
  assert.equal(tables.sales.get("sale1")?.status, "refunded");
  assert.equal(stock(tables), 5000);
  assert.equal(tables.products.get("p1")?.stock, "5.000");
  assert.equal(tables.products.get("p1")?.quantity, "5.000");
  rejects(() => run(tables, refund(1)));
});

test("debt collection is bounded by the balance", () => {
  const tables = seed();
  const pay = (amount: string): Operation => ({ kind: "customer_payment", payload: { customer_id: "c1", amount, payment_method: "cash", note: null } });
  rejects(() => run(tables, pay("0")));
  rejects(() => run(tables, pay("50.001")));
  run(tables, pay("50"));
  assert.equal(fixed(tables.customers.get("c1")?.balance), 0);
});

function harness(items: SyncItem[], outcomes: Record<string, Outcome>) {
  const store = new Map(items.map((i) => [i.id, i]));
  const sent: string[] = [];
  const handlers = {
    send: async (i: SyncItem) => (sent.push(i.id), outcomes[i.id] ?? { status: "synced" as const }),
    save: async (i: SyncItem) => void store.set(i.id, i),
    allowed: () => true,
    wait: async () => undefined,
    now: () => NOW,
  };
  return { store, sent, handlers };
}

test("the queue drains oldest first and holds dependents of a failure", async () => {
  const tables = seed();
  const a = run(tables, { kind: "customer_create", payload: { id: "c2", fields: { name: "سارة" } } }, admin, "a");
  const b = run(tables, { kind: "customer_update", payload: { id: "c2", fields: { name: "سارة م" } } }, admin, "b");
  const c = run(tables, sale("c", 1, "10"), admin, "c");
  const h = harness([c, b, a], { a: { status: "failed", error: "x" } });
  assert.deepEqual(await drainQueue([c, b, a], h.handlers), { synced: 1, interrupted: false });
  assert.deepEqual([...h.sent].sort(), ["a", "c"]);
  assert.equal(h.store.get("b")?.status, "pending");
  assert.deepEqual(countQueue([...h.store.values()]), { pending: 1, failed: 1 });
  assert.deepEqual(countQueue([{ status: "failed" } as SyncItem, { status: "pending" } as SyncItem, { status: "syncing" } as SyncItem]), { pending: 2, failed: 1 });
  assert.deepEqual(withDependents([a, b, c], "a").map((i) => i.id), ["a", "b"]);
});

test("network failures retry three times, then leave unrelated work running", async () => {
  const tables = seed();
  const a = run(tables, sale("a", 1, "10"), admin, "a");
  const b = run(tables, { kind: "expense_create", payload: { id: "e1", shift_id: null, category: "نقل", amount: "5", notes: null, created_at: NOW } }, admin, "b");
  const h = harness([a, b], { a: { status: "retry", error: "net" } });
  assert.equal((await drainQueue([a, b], h.handlers)).interrupted, true);
  assert.equal(h.sent.filter((id) => id === "a").length, 3);
  assert.ok(h.sent.includes("b"));
  assert.equal(h.store.get("a")?.status, "pending");
  assert.equal(h.store.get("b")?.status, "synced");

  const u = harness([a], { a: { status: "retry", error: "net", uncertain: true } });
  await drainQueue([a], u.handlers);
  assert.deepEqual(u.sent, ["a"]);
  assert.equal(u.store.get("a")?.status, "conflict");
});

test("an auth failure keeps the item pending and does not block unrelated work", async () => {
  const tables = seed();
  const a = { ...run(tables, sale("a", 1, "10"), admin, "a"), attempts: 4 };
  const b = run(tables, { kind: "expense_create", payload: { id: "e1", shift_id: null, category: "نقل", amount: "5", notes: null, created_at: NOW } }, admin, "b");
  const h = harness([a, b], { a: { status: "retry", error: "تعذر إكمال المزامنة مع الخادم. ستتم إعادة المحاولة تلقائيًا.", auth: true } });
  const result = await drainQueue([a, b], h.handlers);
  assert.equal(result.interrupted, true);
  assert.equal(h.sent.filter((id) => id === "a").length, 1);
  assert.ok(h.sent.includes("b"));
  assert.equal(h.store.get("a")?.status, "pending");
  assert.equal(h.store.get("a")?.authPaused, undefined);
  assert.equal(h.store.get("b")?.status, "synced");
});

test("later sales of the same product still send after the first sale finishes", async () => {
  const tables = seed();
  const a = run(tables, sale("a", 1, "10"), admin, "a");
  const b = run(tables, sale("b", 1, "10"), admin, "b");
  const h = harness([a, b], {});
  assert.equal((await drainQueue([a, b], h.handlers)).synced, 2);
  assert.deepEqual([...h.sent].sort(), ["a", "b"]);
});

test("a failed product does not block a later sale", async () => {
  const tables = seed();
  const product = run(tables, { kind: "product_create", payload: { id: "p2", fields: { name: "قهوة", barcode: "222", sale_price: "5" }, opening_stock: "3" } }, admin, "p2");
  const invoice = run(tables, sale("c", 1, "5", { items: [{ product_id: "p2", qty: 1, unit_price: "5" }] }), admin, "c");
  const h = harness([product, invoice], { p2: { status: "failed", error: "x" } });
  assert.equal((await drainQueue([product, invoice], h.handlers)).synced, 1);
  assert.deepEqual([...h.sent].sort(), ["c", "p2"]);
  assert.equal(h.store.get("p2")?.status, "failed");
  assert.equal(h.store.get("c")?.status, "synced");
});

test("independent operations flush together without waiting on a slow item", async () => {
  const tables = seed();
  const a = run(tables, sale("a", 1, "10"), admin, "a");
  const b = run(tables, { kind: "expense_create", payload: { id: "e1", shift_id: null, category: "نقل", amount: "5", notes: null, created_at: NOW } }, admin, "b");
  let release: () => void = () => undefined;
  const slow = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started: string[] = [];
  const store = new Map<string, SyncItem>([
    [a.id, a],
    [b.id, b],
  ]);
  const runDrain = drainQueue([a, b], {
    send: async (item) => {
      started.push(item.id);
      if (item.id === "a") {
        await slow;
      }
      return { status: "synced" };
    },
    save: async (item) => void store.set(item.id, item),
    allowed: () => true,
    wait: async () => undefined,
    now: () => NOW,
  });
  for (let tick = 0; tick < 20 && started.length < 2; tick += 1) {
    await Promise.resolve();
  }
  assert.ok(started.includes("a") && started.includes("b"));
  release();
  assert.equal((await runDrain).synced, 2);
});

test("fresh data keeps unsynced changes", () => {
  const tables = seed();
  const a = run(tables, sale("a", 1, "10"), admin, "a");
  const b = run(tables, sale("b", 2, "20"), admin, "b");
  rebase(tables, { products: [{ id: "p1", stock_qty: "9.000" }] }, [a, b], new Set(["a"]));
  assert.equal(stock(tables), 7000);
});

test("rows from the older layout are normalized", () => {
  assert.equal(normalizeRow("shifts", { id: "s", user_id: "u" }).cashier_id, "u");
  assert.equal(normalizeRow("payments", { id: "x", entity_type: "customer", entity_id: "c" }).customer_id, "c");
  assert.equal(normalizeRow("payments", { id: "x", entity_type: "customer", entity_id: "c" }).direction, "in");
  assert.equal(normalizeRow("sale_refund_items", { id: "r", product_id: "p", quantity: 2, unit_price: 5 }).qty, "2.000");
  assert.equal(normalizeRow("sale_refunds", { id: "rf", sale_id: "s", total: 9 }).cash_refund, "9.000");
  const s = normalizeRow("sales", { id: "s", subtotal: 20, discount: 0, total: 20, paid_amount: 20, status: "partial_refund" });
  const i = normalizeRow("sale_items", { id: "i", sale_id: "s", product_id: "p", qty: 2, unit_price: 10, total: 20, refunded_qty: 1 });
  assert.equal(deriveRefunds([s], [i]).refunds[0].total, "10.000");
});

test("local queries filter, sort and limit", async () => {
  const rows = [
    { id: "1", n: "9.000", at: "2026-01-01T10:00:00+00:00" },
    { id: "2", n: "10.000", at: "2026-01-01T10:00:00.500Z" },
    { id: "3", n: "100.000", at: "2025-01-01T00:00:00Z" },
  ];
  const q = () => new LocalQuery(async () => rows, "t");
  assert.deepEqual((await q().select("id").order("n", { ascending: false }).limit(2)).data, [{ id: "3" }, { id: "2" }]);
  assert.deepEqual((await q().select("id").order("at", { ascending: false }).limit(1)).data, [{ id: "2" }]);
  assert.equal((await q().select("id", { count: "exact", head: true }).lte("n", 10)).count, 2);
  assert.equal((await q().select("*").eq("id", "9").maybeSingle()).data, null);
  assert.equal((await q().select("*").in("id", ["1", "2"]).maybeSingle()).error?.code, "PGRST116");
});
