import { cartLineTotal, milliToQtyString, minorToDecimalString } from "@/lib/pos/money";
import { newId } from "@/lib/pos/id";
import { idbClearStores, idbDeleteMissing, idbGetAll, idbPut, POS_RETURNS } from "@/lib/pos/idb";
import { applyReturnStockOnce } from "@/lib/pos/products";
import type { CartItem, PosInvoice } from "@/lib/pos/types";
import { mapCartItem } from "@/lib/ops/map";
import { remainingReturnable, returnedQtyByProduct } from "@/lib/ops/metrics";
import { invokePayloadRpc } from "@/lib/ops/rpc";
import type { SaleReturn } from "@/lib/ops/types";
import { createClient } from "@/lib/supabase/client";
import { bumpLastSyncedAt, readLastSyncedAt, shouldWipeMissing } from "@/lib/sync/cursor";
import { enqueueOp, hasPendingKind } from "@/lib/sync/outbox";
import { mergeRemoteRecords } from "@/lib/sync/merge-list";
import { withOutbox } from "@/lib/sync/track";

export async function loadReturns(): Promise<SaleReturn[]> {
  try {
    return (await idbGetAll<SaleReturn>(POS_RETURNS)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  } catch (error) {
    console.warn("reading returns failed", error);
    return [];
  }
}

export async function saveReturn(entry: SaleReturn): Promise<void> {
  await idbPut(POS_RETURNS, entry);
  if (entry.sync_status !== "synced") {
    await enqueueOp("return", entry.id, entry.idempotency_key, {
      operation: "insert",
      payload: { id: entry.id, sale_id: entry.sale_id, invoice_number: entry.invoice_number },
    });
  }
}

function returnPayload(entry: SaleReturn) {
  return {
    id: entry.id,
    idempotency_key: entry.idempotency_key,
    sale_id: entry.sale_id,
    invoice_number: entry.invoice_number,
    created_at: entry.created_at,
    total: minorToDecimalString(entry.total_minor),
    items: entry.items.map((item) => ({
      product_id: item.product_id,
      name: item.name,
      qty: milliToQtyString(item.qty_milli),
      quantity: milliToQtyString(item.qty_milli),
      unit_price: minorToDecimalString(item.unit_price_minor),
      wholesale_price: minorToDecimalString(item.wholesale_price_minor ?? 0),
      line_total: minorToDecimalString(cartLineTotal(item)),
    })),
  };
}

export async function syncReturn(entry: SaleReturn): Promise<SaleReturn> {
  return withOutbox(
    "return",
    entry.id,
    async () => {
      const working: SaleReturn = { ...entry, sync_status: "syncing", last_error: null };
      await saveReturn(working);
      try {
        const payload = returnPayload(working);
        const result = await invokePayloadRpc("pos_create_return", payload, {
          p_id: payload.id,
          p_idempotency_key: payload.idempotency_key,
          p_sale_id: payload.sale_id,
          p_payload: payload,
        });
        if (result.error) {
          const failed: SaleReturn = { ...working, sync_status: "failed", last_error: result.error.message || "تعذر مزامنة المرتجع." };
          await saveReturn(failed);
          return failed;
        }
        const synced: SaleReturn = { ...working, sync_status: "synced", last_error: null };
        await saveReturn(synced);
        return synced;
      } catch (error) {
        console.warn("return sync failed", error instanceof Error ? error.name : "unknown");
        const failed: SaleReturn = { ...working, sync_status: "failed", last_error: "تعذر مزامنة المرتجع. ستتم إعادة المحاولة تلقائياً." };
        await saveReturn(failed);
        return failed;
      }
    },
    (row) => row.sync_status === "synced",
    entry.idempotency_key,
  );
}

let flushing = false;

export async function flushPendingReturns(): Promise<void> {
  if (flushing) {
    return;
  }
  flushing = true;
  try {
    const pending = (await loadReturns()).filter((row) => row.sync_status !== "synced");
    for (const entry of pending) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      await syncReturn(entry);
    }
  } finally {
    flushing = false;
  }
}

function mapReturnRow(row: Record<string, unknown>): SaleReturn | null {
  const id = typeof row.id === "string" ? row.id : "";
  const sale_id = typeof row.sale_id === "string" ? row.sale_id : "";
  if (!id || !sale_id) {
    return null;
  }
  const rawItems = Array.isArray(row.items) ? row.items : [];
  const items = rawItems.map(mapCartItem).filter((item): item is CartItem => item !== null);
  const total = items.reduce((sum, item) => sum + cartLineTotal(item), 0);
  return {
    id,
    idempotency_key: typeof row.idempotency_key === "string" ? row.idempotency_key : id,
    sale_id,
    invoice_number: typeof row.invoice_number === "string" ? row.invoice_number : "",
    created_at: typeof row.created_at === "string" ? row.created_at : new Date().toISOString(),
    items,
    total_minor: total,
    sync_status: "synced",
    last_error: null,
  };
}

export async function pullReturns(): Promise<SaleReturn[]> {
  const local = await loadReturns();
  try {
    const client = createClient();
    const since = readLastSyncedAt("returns");
    let query = client.from("returns").select("id, sale_id, invoice_number, created_at, updated_at, items, idempotency_key, total").order("created_at", { ascending: false }).limit(500);
    if (since) {
      query = query.gt("updated_at", since);
    }
    let result = await query;
    let incremental = Boolean(since) && !result.error;
    if (result.error) {
      result = (await client.from("returns").select("id, sale_id, invoice_number, created_at, items, idempotency_key, total").order("created_at", { ascending: false }).limit(500)) as typeof result;
      incremental = false;
    }
    if (result.error) {
      throw result.error;
    }
    const remote = (result.data ?? [])
      .map((row) => mapReturnRow(row as Record<string, unknown>))
      .filter((row): row is SaleReturn => row !== null);
    const wipeMissing = shouldWipeMissing(incremental, await hasPendingKind("return"));
    const merged = mergeRemoteRecords(local, remote, wipeMissing).sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (wipeMissing && merged.length === 0) {
      await idbClearStores([POS_RETURNS]);
      bumpLastSyncedAt("returns", [new Date().toISOString()]);
      return [];
    }
    for (const row of merged) {
      await saveReturn(row);
    }
    if (wipeMissing) {
      await idbDeleteMissing(POS_RETURNS, new Set(merged.map((row) => row.id)));
    }
    bumpLastSyncedAt(
      "returns",
      remote.map((row) => row.created_at),
    );
    return merged;
  } catch (error) {
    console.warn("returns pull failed", error);
    return local;
  }
}

export function returnableItems(sale: PosInvoice, history: SaleReturn[]): Array<CartItem & { remaining_milli: number }> {
  const returned = returnedQtyByProduct(history, sale.id);
  return sale.items
    .map((item) => ({
      ...item,
      remaining_milli: remainingReturnable(item.qty_milli, returned.get(item.product_id) ?? 0),
    }))
    .filter((item) => item.remaining_milli > 0);
}

export async function createReturn(
  sale: PosInvoice,
  quantities: Map<string, number>,
): Promise<{ entry: SaleReturn } | { error: string }> {
  const history = await loadReturns();
  const available = returnableItems(sale, history);
  const items: CartItem[] = [];
  for (const line of available) {
    const qty = quantities.get(line.product_id) ?? 0;
    if (qty <= 0) {
      continue;
    }
    if (qty > line.remaining_milli) {
      return { error: `الكمية المرتجعة أكبر من المتبقي لصنف ${line.name}.` };
    }
    items.push({
      product_id: line.product_id,
      name: line.name,
      unit_price_minor: line.unit_price_minor,
      qty_milli: qty,
      wholesale_price_minor: line.wholesale_price_minor ?? 0,
    });
  }
  if (items.length === 0) {
    return { error: "اختر كمية واحدة على الأقل للإرجاع." };
  }
  const id = newId();
  const entry: SaleReturn = {
    id,
    idempotency_key: id,
    sale_id: sale.id,
    invoice_number: sale.invoice_number,
    created_at: new Date().toISOString(),
    items,
    total_minor: items.reduce((sum, item) => sum + cartLineTotal(item), 0),
    sync_status: "pending",
    last_error: null,
  };
  await saveReturn(entry);
  await applyReturnStockOnce(entry.idempotency_key, items);
  const synced = await syncReturn(entry);
  return { entry: synced };
}
