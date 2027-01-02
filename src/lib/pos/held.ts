import { createClient } from "@/lib/supabase/client";
import { idbClearStores, idbDelete, idbDeleteMissing, idbGetAll, idbPut, POS_HELD } from "@/lib/pos/idb";
import { computeCartTotals } from "@/lib/pos/money";
import { newId } from "@/lib/pos/id";
import type { CartItem, HeldInvoice } from "@/lib/pos/types";
import { bumpLastSyncedAt, sinceForPull, shouldWipeMissing } from "@/lib/sync/cursor";
import { completeOp, enqueueOp, hasPendingKind } from "@/lib/sync/outbox";
import { isLocalNewer } from "@/lib/sync/merge-list";
import { withOutbox } from "@/lib/sync/track";

function asHeld(value: unknown): HeldInvoice | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const row = value as Record<string, unknown>;
  const id = typeof row.id === "string" ? row.id : "";
  const discarded = row.discarded === true || row.status === "discarded";
  const items = Array.isArray(row.items) ? (row.items as CartItem[]) : [];
  if (!id || (!discarded && items.length === 0)) {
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
    discarded,
  };
}

export async function loadAllHeldRecords(): Promise<HeldInvoice[]> {
  try {
    return (await idbGetAll<HeldInvoice>(POS_HELD)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  } catch (error) {
    console.warn("reading held invoices failed", error);
    return [];
  }
}

export async function loadHeldInvoices(): Promise<HeldInvoice[]> {
  return (await loadAllHeldRecords()).filter((row) => !row.discarded);
}

export async function saveHeldLocal(invoice: HeldInvoice): Promise<void> {
  await idbPut(POS_HELD, invoice);
  if (invoice.sync_status !== "synced") {
    await enqueueOp("held", invoice.id, undefined, {
      operation: invoice.discarded ? "delete" : "upsert",
      payload: { id: invoice.id, discarded: invoice.discarded === true, updated_at: invoice.updated_at },
    });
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
    discarded: false,
  };
}

export async function syncHeldInvoice(invoice: HeldInvoice): Promise<HeldInvoice> {
  return withOutbox(
    "held",
    invoice.id,
    async () => {
      const client = createClient();
      if (invoice.discarded) {
        const result = await client.from("held_invoices").delete().eq("id", invoice.id);
        if (result.error && result.error.code !== "PGRST205" && result.error.code !== "42P01") {
          console.warn("held invoice cloud delete failed", result.error.message);
          const failed = { ...invoice, sync_status: "failed" as const };
          await saveHeldLocal(failed);
          return failed;
        }
        await deleteHeldLocal(invoice.id);
        await completeOp(`held:${invoice.id}`);
        return { ...invoice, sync_status: "synced" };
      }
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

export async function flushPendingHeld(): Promise<void> {
  for (const invoice of await loadAllHeldRecords()) {
    if (invoice.sync_status !== "synced") {
      await syncHeldInvoice(invoice);
    }
  }
}

export async function removeHeldInvoice(id: string): Promise<void> {
  const current = (await loadAllHeldRecords()).find((row) => row.id === id);
  const discarded: HeldInvoice = {
    id,
    created_at: current?.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
    items: current?.items ?? [],
    subtotal_minor: current?.subtotal_minor ?? 0,
    total_minor: current?.total_minor ?? 0,
    sync_status: "pending",
    discarded: true,
  };
  await saveHeldLocal(discarded);
  try {
    await syncHeldInvoice(discarded);
  } catch (error) {
    console.warn("held invoice discard sync failed", error instanceof Error ? error.name : "unknown");
  }
}

export async function pullHeldInvoices(): Promise<HeldInvoice[]> {
  const local = await loadAllHeldRecords();
  const discarded = new Set(local.filter((row) => row.discarded).map((row) => row.id));
  try {
    const since = sinceForPull("held_invoices");
    let query = createClient().from("held_invoices").select("id, items, subtotal_minor, total_minor, created_at, updated_at, status");
    if (since) {
      query = query.gt("updated_at", since);
    }
    let result = await query;
    let incremental = Boolean(since) && !result.error;
    if (result.error) {
      result = await createClient().from("held_invoices").select("id, items, subtotal_minor, total_minor, created_at, updated_at, status");
      incremental = false;
    }
    if (result.error) {
      throw result.error;
    }
    const remote = (result.data ?? []).map((row) => asHeld(row)).filter((row): row is HeldInvoice => Boolean(row));
    const wipeMissing = shouldWipeMissing(incremental, await hasPendingKind("held"));
    const byId = new Map<string, HeldInvoice>();
    if (!wipeMissing) {
      for (const row of local) {
        byId.set(row.id, row);
      }
    }
    for (const invoice of remote) {
      if (!wipeMissing && discarded.has(invoice.id)) {
        continue;
      }
      const current = byId.get(invoice.id);
      if (current && isLocalNewer(current, invoice)) {
        continue;
      }
      if (!current || invoice.updated_at >= current.updated_at) {
        byId.set(invoice.id, { ...invoice, sync_status: "synced", discarded: false });
      }
    }
    const merged = [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (wipeMissing && merged.length === 0) {
      await idbClearStores([POS_HELD]);
      bumpLastSyncedAt("held_invoices", [new Date().toISOString()]);
      return [];
    }
    for (const invoice of merged) {
      await idbPut(POS_HELD, invoice);
    }
    if (wipeMissing) {
      await idbDeleteMissing(POS_HELD, new Set(merged.map((row) => row.id)));
    }
    bumpLastSyncedAt(
      "held_invoices",
      remote.map((row) => row.updated_at),
    );
    return merged.filter((row) => !row.discarded);
  } catch (error) {
    console.warn("held invoices pull failed", error);
    return local.filter((row) => !row.discarded);
  }
}
