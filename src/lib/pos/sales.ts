import { DEFAULT_STORE_NAME, readBranding } from "@/lib/branding";
import { createClient } from "@/lib/supabase/client";
import { computeCartTotals, cartLineTotal } from "@/lib/pos/money";
import { idbGetAll, idbPut, POS_INVOICES } from "@/lib/pos/idb";
import { newId } from "@/lib/pos/id";
import { nextInvoiceNumber } from "@/lib/pos/sequence";
import { milliToQtyString, minorToDecimalString } from "@/lib/pos/money";
import type { CartItem, PaymentMethod, PosInvoice, SplitTender } from "@/lib/pos/types";
import { enqueueOp } from "@/lib/sync/outbox";
import { withOutbox } from "@/lib/sync/track";

export function buildInvoice(input: {
  items: CartItem[];
  payment_method: PaymentMethod;
  split?: SplitTender | null;
  idempotency_key?: string;
}): PosInvoice {
  const totals = computeCartTotals(input.items);
  const id = input.idempotency_key || newId();
  const created_at = new Date().toISOString();
  return {
    id,
    idempotency_key: id,
    invoice_number: nextInvoiceNumber(),
    created_at,
    payment_method: input.payment_method,
    items: input.items,
    subtotal_minor: totals.subtotalMinor,
    total_minor: totals.totalMinor,
    paid_minor: totals.totalMinor,
    split: input.payment_method === "mixed" ? input.split ?? null : null,
    sync_status: "pending",
    last_error: null,
  };
}

export async function saveInvoice(invoice: PosInvoice): Promise<void> {
  await idbPut(POS_INVOICES, invoice);
  if (invoice.sync_status !== "synced") {
    await enqueueOp("sale", invoice.id, invoice.idempotency_key, {
      operation: "insert",
      payload: {
        id: invoice.id,
        idempotency_key: invoice.idempotency_key,
        invoice_number: invoice.invoice_number,
        total_minor: invoice.total_minor,
      },
    });
  }
}

export async function loadInvoices(): Promise<PosInvoice[]> {
  try {
    return await idbGetAll<PosInvoice>(POS_INVOICES);
  } catch (error) {
    console.warn("reading local invoices failed", error);
    return [];
  }
}

export async function pendingInvoices(): Promise<PosInvoice[]> {
  return (await loadInvoices()).filter((invoice) => invoice.sync_status !== "synced");
}

function storeName(): string {
  try {
    return readBranding().store_name || DEFAULT_STORE_NAME;
  } catch {
    return DEFAULT_STORE_NAME;
  }
}

function salePayload(invoice: PosInvoice) {
  const store_name = storeName();
  return {
    id: invoice.id,
    idempotency_key: invoice.idempotency_key,
    client_sync_id: invoice.idempotency_key,
    store_name,
    storeName: store_name,
    payment_method: invoice.payment_method,
    created_at: invoice.created_at,
    subtotal: minorToDecimalString(invoice.subtotal_minor),
    total: minorToDecimalString(invoice.total_minor),
    paid_amount: minorToDecimalString(invoice.paid_minor),
    cash_paid: invoice.split ? minorToDecimalString(invoice.split.cash_minor) : invoice.payment_method === "cash" ? minorToDecimalString(invoice.paid_minor) : "0.000",
    card_paid: invoice.split ? minorToDecimalString(invoice.split.card_minor) : invoice.payment_method === "card" ? minorToDecimalString(invoice.paid_minor) : "0.000",
    transfer_paid: invoice.split ? minorToDecimalString(invoice.split.transfer_minor) : invoice.payment_method === "transfer" ? minorToDecimalString(invoice.paid_minor) : "0.000",
    items: invoice.items.map((item) => ({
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

export async function syncInvoice(invoice: PosInvoice): Promise<PosInvoice> {
  return withOutbox(
    "sale",
    invoice.id,
    async () => {
      const client = createClient();
      const payload = salePayload(invoice);
      const result = await client.rpc("pos_create_sale", { p_payload: payload });
      if (result.error) {
        const retry = await client.rpc("pos_create_sale", { payload });
        if (retry.error) {
          const failed: PosInvoice = {
            ...invoice,
            sync_status: "failed",
            last_error: retry.error.message || result.error.message,
          };
          await saveInvoice(failed);
          return failed;
        }
        const body = (retry.data ?? {}) as { invoice_number?: string };
        const synced: PosInvoice = {
          ...invoice,
          invoice_number: body.invoice_number || invoice.invoice_number,
          sync_status: "synced",
          last_error: null,
        };
        await saveInvoice(synced);
        return synced;
      }
      const body = (Array.isArray(result.data) ? result.data[0] : result.data) as { invoice_number?: string } | null;
      const synced: PosInvoice = {
        ...invoice,
        invoice_number: body?.invoice_number || invoice.invoice_number,
        sync_status: "synced",
        last_error: null,
      };
      await saveInvoice(synced);
      return synced;
    },
    (row) => row.sync_status === "synced",
    invoice.idempotency_key,
  );
}

let flushing = false;

export async function flushPendingSales(): Promise<void> {
  if (flushing) {
    return;
  }
  flushing = true;
  try {
    const pending = await pendingInvoices();
    for (const invoice of pending) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      const working: PosInvoice = { ...invoice, sync_status: "syncing" };
      await saveInvoice(working);
      await syncInvoice(working);
    }
  } finally {
    flushing = false;
  }
}
