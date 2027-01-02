import { createClient } from "@/lib/supabase/client";
import { idbClearStores, idbDeleteMissing, POS_INVOICES } from "@/lib/pos/idb";
import { loadInvoices, saveInvoice } from "@/lib/pos/sales";
import type { PosInvoice } from "@/lib/pos/types";
import { mapSaleRow } from "@/lib/ops/map";
import { bumpLastSyncedAt, sinceForPull, shouldWipeMissing } from "@/lib/sync/cursor";
import { hasPendingKind } from "@/lib/sync/outbox";

function richerItems(local: PosInvoice, remote: PosInvoice): boolean {
  if (local.items.length === 0) {
    return false;
  }
  if (remote.items.length === 0) {
    return true;
  }
  return local.items.some((item, index) => {
    const other = remote.items[index];
    return Boolean(item.name && !other?.name) || ((item.wholesale_price_minor ?? 0) > 0 && (other?.wholesale_price_minor ?? 0) === 0);
  });
}

function mergeSales(local: PosInvoice[], remote: PosInvoice[], wipeMissing = false): PosInvoice[] {
  const byId = new Map(remote.map((sale) => [sale.id, sale]));
  for (const sale of local) {
    const current = byId.get(sale.id);
    if (!current) {
      if (!wipeMissing) {
        byId.set(sale.id, sale);
      }
      continue;
    }
    if (!wipeMissing && sale.sync_status !== "synced") {
      byId.set(sale.id, sale);
      continue;
    }
    if (richerItems(sale, current)) {
      byId.set(sale.id, {
        ...current,
        items: sale.items,
        invoice_number: current.invoice_number || sale.invoice_number,
      });
    }
  }
  return [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

async function fetchCloudSales(): Promise<{ rows: PosInvoice[]; incremental: boolean }> {
  const client = createClient();
  const since = sinceForPull("sales");
  const selects = [
    "id, invoice_number, created_at, updated_at, payment_method, total, subtotal, items, idempotency_key",
    "id, invoice_number, created_at, payment_method, total, subtotal, items, idempotency_key",
    "id, invoice_number, created_at, payment_method, total",
  ];
  for (const columns of selects) {
    let query = client.from("sales").select(columns).order("created_at", { ascending: false }).limit(500);
    if (since) {
      query = columns.includes("updated_at") ? query.gt("updated_at", since) : query.gt("created_at", since);
    }
    const result = await query;
    if (!result.error) {
      return {
        incremental: Boolean(since) && columns.includes("updated_at"),
        rows: (result.data ?? [])
          .map((row) => mapSaleRow(row as unknown as Record<string, unknown>))
          .filter((row): row is PosInvoice => row !== null),
      };
    }
  }
  throw new Error("cloud sales unavailable");
}

export function hydrateSaleItems(
  sales: PosInvoice[],
  catalog: Array<{ id: string; name: string; unit?: string; wholesale_price_minor?: number }>,
): PosInvoice[] {
  const byId = new Map(catalog.map((product) => [product.id, product]));
  return sales.map((sale) => ({
    ...sale,
    items: sale.items.map((item) => {
      const product = byId.get(item.product_id);
      if (!product) {
        return item;
      }
      return {
        ...item,
        name: item.name || product.name,
        unit: item.unit || product.unit || "قطعة",
        wholesale_price_minor: (item.wholesale_price_minor ?? 0) > 0 ? item.wholesale_price_minor : product.wholesale_price_minor ?? 0,
      };
    }),
  }));
}

export async function loadSalesHistory(): Promise<PosInvoice[]> {
  const local = await loadInvoices();
  try {
    const pulled = await fetchCloudSales();
    const wipeMissing = shouldWipeMissing(pulled.incremental, await hasPendingKind("sale"));
    const merged = mergeSales(local, pulled.rows, wipeMissing);
    if (wipeMissing && merged.length === 0) {
      await idbClearStores([POS_INVOICES]);
      bumpLastSyncedAt("sales", [new Date().toISOString()]);
      return [];
    }
    for (const sale of merged) {
      if (sale.sync_status === "synced") {
        await saveInvoice(sale);
      }
    }
    if (wipeMissing) {
      await idbDeleteMissing(POS_INVOICES, new Set(merged.map((sale) => sale.id)));
    }
    bumpLastSyncedAt(
      "sales",
      pulled.rows.map((row) => row.created_at),
    );
    return merged;
  } catch (error) {
    console.warn("sales pull failed", error);
    return local.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
}
