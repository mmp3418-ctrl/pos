import { createClient } from "@/lib/supabase/client";
import { idbDelete, idbGetAll, idbPut, POS_HELD } from "@/lib/pos/idb";
import { computeCartTotals } from "@/lib/pos/money";
import { newId } from "@/lib/pos/id";
import type { CartItem, HeldInvoice } from "@/lib/pos/types";
import { completeOp, enqueueOp } from "@/lib/sync/outbox";
import { withOutbox } from "@/lib/sync/track";

function asHeld(value: unknown): HeldInvoice | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const row = value as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : "";
  const items = Array.isArray(row.items) ? (row.items as CartItem[]) : [];
  if (!id || items.length === 0) {
    return null;
  }
  const totals = computeCartTotals(items);
  return {
    id,
    created_at: typeof row.created_at === "string" ? row.created_at : new Date().toISOString(),
    updated_at: typeof row.updated_at === "string" ? row.updated_at : new Date().toISOString(),
    items,
    subtotal_minor: typeof row.subtotal_minor === "number" ? row.subtotal_minor : totals.subtotalMinor,
    total_minor: typeof row.total_minor === "number" ? row.total_minor : totals.totalMinor,
    sync_status: row.sync_status === "synced" ? "synced" : row.sync_status === "failed" ? "failed" : "pending",
  };
}

export async function loadHeldInvoices(): Promise<HeldInvoice[]> {
  try {
    return (await idbGetAll<HeldInvoice>(POS_HELD)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  } catch (error) {
    console.warn("reading held invoices failed", error);
    return [];
  }
}

export async function saveHeldLocal(invoice: HeldInvoice): Promise<void> {
  await idbPut(POS_HELD, invoice);
  if (invoice.sync_status !== "synced") {
    await enqueueOp("held", invoice.id);
  }
}

export async function deleteHeldLocal(id: string): Promise<void> {
  await idbDelete(POS_HELD, id);
}

export function createHeldInvoice(items: CartItem[]): HeldInvoice {
  const now = new Date().toISOString();
  const totals = computeCartTotals(items);
  return {
    id: newId(),
    created_at: now,
    updated_at: now,
    items,
    subtotal_minor: totals.subtotalMinor,
    total_minor: totals.totalMinor,
    sync_status: "pending",
  };
}

export async function syncHeldInvoice(invoice: HeldInvoice): Promise<HeldInvoice> {
  return withOutbox(
    "held",
    invoice.id,
    async () => {
      const client = createClient();
      const payload = {
        id: invoice.id,
        items: invoice.items,
        subtotal_minor: invoice.subtotal_minor,
        total_minor: invoice.total_minor,
        created_at: invoice.created_at,
        updated_at: invoice.updated_at,
        status: "held",
      };
      const result = await client.from("held_invoices").upsert(payload, { onConflict: "id" });
      const next = { ...invoice, sync_status: result.error ? "failed" : "synced" } as HeldInvoice;
      if (result.error) {
        console.warn("held invoice cloud save failed", result.error.message);
      }
      await saveHeldLocal(next);
      return next;
    },
    (row) => row.sync_status === "synced",
  );
}

export async function removeHeldInvoice(id: string): Promise<void> {
  await deleteHeldLocal(id);
  await completeOp(`held:${id}`);
  const result = await createClient().from("held_invoices").delete().eq("id", id);
  if (result.error) {
    console.warn("held invoice cloud delete failed", result.error.message);
  }
}

export async function pullHeldInvoices(): Promise<HeldInvoice[]> {
  const local = await loadHeldInvoices();
  const result = await createClient().from("held_invoices").select("id, items, subtotal_minor, total_minor, created_at, updated_at, status");
  if (result.error) {
    return local;
  }
  const remote = (result.data ?? []).map((row) => asHeld(row)).filter((row): row is HeldInvoice => Boolean(row));
  const byId = new Map(local.map((row) => [row.id, row]));
  for (const invoice of remote) {
    const current = byId.get(invoice.id);
    if (!current || invoice.updated_at >= current.updated_at) {
      byId.set(invoice.id, { ...invoice, sync_status: "synced" });
    }
  }
  const merged = [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  for (const invoice of merged) {
    await saveHeldLocal(invoice);
  }
  return merged;
}
