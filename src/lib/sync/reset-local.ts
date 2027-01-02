import { writeBranding } from "@/lib/branding";
import { clearCart } from "@/lib/pos/cart";
import { idbClearStores, POS_EXPENSES, POS_HELD, POS_INVOICES, POS_PRODUCTS, POS_RETURNS, STOCK_APPLIED } from "@/lib/pos/idb";
import { writePinnedIds } from "@/lib/pos/pinned";
import { resetDocumentSequences } from "@/lib/pos/sequence";
import { notifyProductsChanged } from "@/lib/products/bus";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";
import { createClient } from "@/lib/supabase/client";
import { completeOp, loadOutbox, pendingOutbox } from "@/lib/sync/outbox";
import { OPERATIONAL_TABLES, shouldApplyAuthoritativeEmpty, shouldWipeForEmptyRemote, type OperationalCounts } from "@/lib/sync/merge-list";
import { readStoreSettings } from "@/lib/settings/storage";
import type { SyncKind } from "@/lib/sync/types";

export const OPERATIONAL_RESET_EVENT = "manzuma.operational-reset";

const OPERATIONAL_KINDS: ReadonlySet<SyncKind> = new Set(["product", "sale", "held", "return", "expense"]);

let wiping = false;
let emptiedThisSession = false;

export function preservedStoreName(): string {
  return readStoreSettings().organization.store_name.trim() || DEFAULT_STORE_NAME;
}

export function notifyOperationalReset(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new Event(OPERATIONAL_RESET_EVENT));
  notifyProductsChanged();
}

export function subscribeOperationalReset(onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.addEventListener(OPERATIONAL_RESET_EVENT, onChange);
  return () => window.removeEventListener(OPERATIONAL_RESET_EVENT, onChange);
}

async function dropOperationalOutbox(): Promise<void> {
  for (const op of await loadOutbox()) {
    if (OPERATIONAL_KINDS.has(op.kind)) {
      await completeOp(op.op_key);
    }
  }
}

export async function wipeOperationalLocalData(): Promise<void> {
  if (wiping) {
    return;
  }
  wiping = true;
  const storeName = preservedStoreName();
  try {
    await idbClearStores([POS_PRODUCTS, POS_INVOICES, POS_HELD, POS_RETURNS, POS_EXPENSES, STOCK_APPLIED]);
    await dropOperationalOutbox();
    writePinnedIds([]);
    clearCart();
    resetDocumentSequences();
    writeBranding({ store_name: storeName, setup_completed: true });
    notifyOperationalReset();
  } finally {
    wiping = false;
  }
}

async function countTable(table: (typeof OPERATIONAL_TABLES)[number]): Promise<number | null> {
  const client = createClient();
  const headed = await client.from(table).select("id", { count: "exact", head: true });
  if (!headed.error && typeof headed.count === "number") {
    return headed.count;
  }
  const fallback = await client.from(table).select("id").limit(1);
  if (fallback.error) {
    return null;
  }
  return (fallback.data ?? []).length;
}

let lastProbe: { at: number; counts: OperationalCounts | null } | null = null;

export async function probeOperationalCounts(force = false): Promise<OperationalCounts | null> {
  if (!force && lastProbe && Date.now() - lastProbe.at < 3_000) {
    return lastProbe.counts;
  }
  try {
    const entries = await Promise.all(OPERATIONAL_TABLES.map(async (table) => [table, await countTable(table)] as const));
    const counts = {} as OperationalCounts;
    for (const [table, count] of entries) {
      if (count === null) {
        lastProbe = { at: Date.now(), counts: null };
        return null;
      }
      counts[table] = count;
    }
    lastProbe = { at: Date.now(), counts };
    return counts;
  } catch (error) {
    console.warn("operational remote probe failed", error);
    lastProbe = { at: Date.now(), counts: null };
    return null;
  }
}

export async function maybeApplyAuthoritativeEmpty(): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }
  const counts = await probeOperationalCounts();
  const emptyRemote = shouldApplyAuthoritativeEmpty(counts);
  if (!emptyRemote) {
    emptiedThisSession = false;
    return false;
  }
  const pendingOperational = (await pendingOutbox()).filter((op) => OPERATIONAL_KINDS.has(op.kind)).length;
  if (!shouldWipeForEmptyRemote(emptyRemote, pendingOperational, emptiedThisSession)) {
    return false;
  }
  await wipeOperationalLocalData();
  emptiedThisSession = true;
  return true;
}
