import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import { loadPosCatalog } from "@/lib/pos/catalog";
import { getSaleErrorMessage } from "@/lib/pos/errors";
import { parseCompleteSaleResult } from "@/lib/pos/sale-result";
import type { CompleteSaleArgs, CompleteSaleResult } from "@/types/database";

export { loadPosCatalog };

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

  return { data: sale, error: null };
}
