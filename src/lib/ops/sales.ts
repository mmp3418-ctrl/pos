import { createClient } from "@/lib/supabase/client";
import { loadInvoices, saveInvoice } from "@/lib/pos/sales";
import type { PosInvoice } from "@/lib/pos/types";
import { mapSaleRow } from "@/lib/ops/map";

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

function mergeSales(local: PosInvoice[], remote: PosInvoice[]): PosInvoice[] {
  const byId = new Map(remote.map((sale) => [sale.id, sale]));
  for (const sale of local) {
    const current = byId.get(sale.id);
    if (!current || sale.sync_status !== "synced") {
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

async function fetchCloudSales(): Promise<PosInvoice[]> {
  const client = createClient();
  const query = await client
    .from("sales")
    .select("id, invoice_number, created_at, payment_method, total, subtotal, items, idempotency_key")
    .order("created_at", { ascending: false })
    .limit(500);
  const rows = query.error
    ? await client.from("sales").select("id, invoice_number, created_at, payment_method, total").order("created_at", { ascending: false }).limit(500)
    : query;
  if (rows.error) {
    throw new Error(rows.error.message || "تعذر تحميل المبيعات.");
  }
  return (rows.data ?? [])
    .map((row) => mapSaleRow(row as Record<string, unknown>))
    .filter((row): row is PosInvoice => row !== null);
}

export function hydrateSaleItems(sales: PosInvoice[], catalog: Array<{ id: string; name: string; wholesale_price_minor?: number }>): PosInvoice[] {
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
        wholesale_price_minor: (item.wholesale_price_minor ?? 0) > 0 ? item.wholesale_price_minor : product.wholesale_price_minor ?? 0,
      };
    }),
  }));
}

export async function loadSalesHistory(): Promise<PosInvoice[]> {
  const local = await loadInvoices();
  try {
    const remote = await fetchCloudSales();
    const merged = mergeSales(local, remote);
    for (const sale of merged) {
      if (sale.sync_status === "synced") {
        await saveInvoice(sale);
      }
    }
    return merged;
  } catch (error) {
    console.warn("sales pull failed", error);
    return local.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
}
