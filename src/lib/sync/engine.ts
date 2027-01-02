import { flushPendingCatalog, loadLocalCatalog, pullCloudCatalog, syncCatalogProduct } from "@/lib/products/catalog";
import { flushPendingOps as flushDomainOps } from "@/lib/ops/flush";
import { loadExpenses, pullExpenses, syncExpense } from "@/lib/ops/expenses";
import { loadReturns, pullReturns, syncReturn } from "@/lib/ops/returns";
import { loadSalesHistory } from "@/lib/ops/sales";
import { flushPendingHeld, loadAllHeldRecords, pullHeldInvoices, syncHeldInvoice } from "@/lib/pos/held";
import { flushPendingUsers, listUsers, readLocalUsers, syncUser } from "@/lib/settings/users";
import { loadInvoices, syncInvoice } from "@/lib/pos/sales";
import { flushStoreSettings, pullStoreSettings } from "@/lib/settings/rpc";
import { completeOp, pendingOutbox, saveOutboxOp } from "@/lib/sync/outbox";
import { recordSyncOp } from "@/lib/sync/record";
import { maybeApplyAuthoritativeEmpty } from "@/lib/sync/reset-local";
import { setSyncFlushing } from "@/lib/sync/status";
import { isOpInflight } from "@/lib/sync/track";
import type { OutboxOp } from "@/lib/sync/types";

const FLUSH_MS = 2_500;
const PULL_MS = 10_000;

let flushing = false;
let started = false;

async function dispatch(op: OutboxOp): Promise<void> {
  if (op.kind === "product") {
    const product = (await loadLocalCatalog()).find((row) => row.id === op.entity_id);
    if (!product) {
      await completeOp(op.op_key);
      return;
    }
    if (product.sync_status === "synced") {
      await completeOp(op.op_key);
      await recordSyncOp(op);
      return;
    }
    await syncCatalogProduct(product);
    return;
  }
  if (op.kind === "sale") {
    const invoice = (await loadInvoices()).find((row) => row.id === op.entity_id || row.idempotency_key === op.op_key);
    if (!invoice || invoice.sync_status === "synced") {
      await completeOp(op.op_key);
      if (invoice) {
        await recordSyncOp(op);
      }
      return;
    }
    await syncInvoice(invoice);
    return;
  }
  if (op.kind === "return") {
    const entry = (await loadReturns()).find((row) => row.id === op.entity_id || row.idempotency_key === op.op_key);
    if (!entry || entry.sync_status === "synced") {
      await completeOp(op.op_key);
      if (entry) {
        await recordSyncOp(op);
      }
      return;
    }
    await syncReturn(entry);
    return;
  }
  if (op.kind === "expense") {
    const entry = (await loadExpenses()).find((row) => row.id === op.entity_id);
    if (!entry || entry.sync_status === "synced") {
      await completeOp(op.op_key);
      if (entry) {
        await recordSyncOp(op);
      }
      return;
    }
    await syncExpense(entry);
    return;
  }
  if (op.kind === "held") {
    const invoice = (await loadAllHeldRecords()).find((row) => row.id === op.entity_id);
    if (!invoice) {
      await completeOp(op.op_key);
      return;
    }
    if (invoice.sync_status === "synced") {
      await completeOp(op.op_key);
      await recordSyncOp(op);
      return;
    }
    await syncHeldInvoice(invoice);
    return;
  }
  if (op.kind === "user") {
    const user = readLocalUsers().find((row) => row.id === op.entity_id);
    if (!user || user.sync_status === "synced") {
      await completeOp(op.op_key);
      if (user) {
        await recordSyncOp(op);
      }
      return;
    }
    await syncUser(user);
    return;
  }
  await flushStoreSettings();
}

export async function flushOutbox(): Promise<void> {
  if (flushing) {
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return;
  }
  flushing = true;
  setSyncFlushing(true);
  try {
    for (const op of await pendingOutbox()) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      if (isOpInflight(op.op_key)) {
        continue;
      }
      try {
        await dispatch(op);
      } catch (error) {
        console.warn("outbox dispatch failed", error instanceof Error ? error.name : "unknown");
        await saveOutboxOp({
          ...op,
          attempts: op.attempts + 1,
          status: "failed",
          last_error: "تعذر الدفع إلى السحابة. ستتم إعادة المحاولة تلقائياً.",
        });
      }
    }
  } catch (error) {
    console.warn("outbox flush failed", error instanceof Error ? error.name : "unknown");
  } finally {
    flushing = false;
    setSyncFlushing(false);
  }
}

export async function flushAllPending(): Promise<void> {
  try {
    if (await maybeApplyAuthoritativeEmpty()) {
      await flushStoreSettings();
      await flushPendingUsers();
      return;
    }
    await flushOutbox();
    await flushPendingCatalog();
    await flushPendingHeld();
    await flushDomainOps();
    await flushStoreSettings();
    await flushPendingUsers();
  } catch (error) {
    console.warn("pending flush failed", error instanceof Error ? error.name : "unknown");
  }
}

export async function reconcileCloud(): Promise<void> {
  try {
    await flushAllPending();
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }
    await Promise.allSettled([
      pullCloudCatalog(),
      loadSalesHistory(),
      pullReturns(),
      pullExpenses(),
      pullHeldInvoices(),
      pullStoreSettings(),
      listUsers(),
    ]);
  } catch (error) {
    console.warn("cloud reconcile failed", error instanceof Error ? error.name : "unknown");
  }
}

export function startSyncEngine(): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  if (started) {
    return () => undefined;
  }
  started = true;
  const ignore = (job: Promise<unknown>) => {
    void job.catch((error) => {
      console.warn("sync engine failed", error instanceof Error ? error.name : "unknown");
    });
  };
  const runFlush = () => {
    ignore(flushAllPending());
  };
  const runReconcile = () => {
    ignore(reconcileCloud());
  };
  const onOnline = () => {
    ignore(reconcileCloud());
  };
  const onForeground = () => {
    if (document.visibilityState === "visible") {
      ignore(reconcileCloud());
    }
  };
  window.addEventListener("online", onOnline);
  window.addEventListener("focus", onForeground);
  document.addEventListener("visibilitychange", onForeground);
  const flushTimer = window.setInterval(runFlush, FLUSH_MS);
  const pullTimer = window.setInterval(runReconcile, PULL_MS);
  ignore(reconcileCloud());
  return () => {
    started = false;
    window.removeEventListener("online", onOnline);
    window.removeEventListener("focus", onForeground);
    document.removeEventListener("visibilitychange", onForeground);
    window.clearInterval(flushTimer);
    window.clearInterval(pullTimer);
  };
}
