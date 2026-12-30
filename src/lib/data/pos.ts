import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import { loadPosCatalog } from "@/lib/pos/catalog";
import { getSaleErrorMessage } from "@/lib/pos/errors";
import { parseCompleteSaleResult } from "@/lib/pos/sale-result";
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

function isMissingInstantRpc(message: string | undefined): boolean {
  if (!message) {
    return false;
  }

  return message.includes("complete_sale_instant");
}

export async function completeSaleInstant(
  db: AppDb,
  args: CompleteSaleInstantArgs,
  fallback: CompleteSaleArgs,
): Promise<{ data: CompleteSaleResult | null; error: string | null }> {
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

    return { data: await withStoredInvoiceNumber(db, sale), error: null };
  }

  if (isMissingInstantRpc(instant.error.message)) {
    return completeSale(db, fallback);
  }

  return { data: null, error: getSaleErrorMessage(instant.error) };
}
