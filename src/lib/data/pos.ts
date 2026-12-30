import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import { loadPosCatalog } from "@/lib/pos/catalog";
import { getSaleErrorMessage } from "@/lib/pos/errors";
import { parseCompleteSaleResult } from "@/lib/pos/sale-result";
import { persistInvoiceSnapshot } from "@/lib/data/invoice-snapshot";
import type { InvoiceIdentitySnapshot } from "@/lib/pos/types";
import type {
  CompleteSaleArgs,
  CompleteSaleInstantArgs,
  CompleteSaleResult,
} from "@/types/database";

export { loadPosCatalog };

async function withStoredInvoiceNumber(
  db: AppDb,
  sale: CompleteSaleResult,
): Promise<CompleteSaleResult> {
  const stored = await db
    .from("sales")
    .select("invoice_number")
    .eq("id", sale.sale_id)
    .maybeSingle();

  if (stored.data?.invoice_number) {
    return { ...sale, invoice_number: stored.data.invoice_number };
  }

  return sale;
}

export async function completeSale(
  db: AppDb,
  args: CompleteSaleArgs,
): Promise<{ data: CompleteSaleResult | null; error: string | null }> {
  const { data, error } = await db.rpc("complete_sale", args);

  if (error) {
    return { data: null, error: getSaleErrorMessage(error) };
  }

  const sale = parseCompleteSaleResult(data);
  await afterSuccessfulMutation("complete_sale");

  if (!sale) {
    return {
      data: null,
      error: "تم تنفيذ البيع لكن تعذر قراءة نتيجة الفاتورة.",
    };
  }

  return { data: await withStoredInvoiceNumber(db, sale), error: null };
}

function isMissingRpc(message: string | undefined, name: string): boolean {
  if (!message) {
    return false;
  }

  return message.includes(name);
}

async function finishSale(
  db: AppDb,
  sale: CompleteSaleResult,
  snapshot?: InvoiceIdentitySnapshot,
): Promise<CompleteSaleResult> {
  const stored = await withStoredInvoiceNumber(db, sale);
  if (snapshot) {
    await persistInvoiceSnapshot(db, {
      saleId: stored.sale_id,
      invoiceNumber: stored.invoice_number,
      snapshot,
    });
    await db.rpc("freeze_invoice_identity", { p_sale_id: stored.sale_id });
  }
  return stored;
}

export async function completeSaleInstant(
  db: AppDb,
  args: CompleteSaleInstantArgs,
  fallback: CompleteSaleArgs,
  options?: {
    idempotencyKey?: string;
    snapshot?: InvoiceIdentitySnapshot;
  },
): Promise<{ data: CompleteSaleResult | null; error: string | null }> {
  if (options?.idempotencyKey) {
    const keyed = await db.rpc("complete_sale_instant_keyed", {
      ...args,
      p_idempotency_key: options.idempotencyKey,
    });

    if (!keyed.error) {
      const sale = parseCompleteSaleResult(keyed.data);
      await afterSuccessfulMutation("complete_sale");

      if (!sale) {
        return {
          data: null,
          error: "تم تنفيذ البيع لكن تعذر قراءة نتيجة الفاتورة.",
        };
      }

      return { data: await finishSale(db, sale, options.snapshot), error: null };
    }

    if (!isMissingRpc(keyed.error.message, "complete_sale_instant_keyed")) {
      return { data: null, error: getSaleErrorMessage(keyed.error) };
    }
  }

  const instant = await db.rpc("complete_sale_instant", args);

  if (!instant.error) {
    const sale = parseCompleteSaleResult(instant.data);
    await afterSuccessfulMutation("complete_sale");

    if (!sale) {
      return {
        data: null,
        error: "تم تنفيذ البيع لكن تعذر قراءة نتيجة الفاتورة.",
      };
    }

    return { data: await finishSale(db, sale, options?.snapshot), error: null };
  }

  if (isMissingRpc(instant.error.message, "complete_sale_instant")) {
    const fallbackResult = await completeSale(db, fallback);
    if (fallbackResult.data) {
      return {
        data: await finishSale(db, fallbackResult.data, options?.snapshot),
        error: null,
      };
    }
    return fallbackResult;
  }

  return { data: null, error: getSaleErrorMessage(instant.error) };
}
