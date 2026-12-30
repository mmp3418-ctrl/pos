import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import { loadSalesModule } from "@/lib/sales/catalog";
import { fetchSaleDetails } from "@/lib/sales/details";
import { getRefundErrorMessage } from "@/lib/sales/errors";
import type { RefundSaleArgs } from "@/types/database";

export { fetchSaleDetails, loadSalesModule };

export async function refundSale(
  db: AppDb,
  args: RefundSaleArgs,
): Promise<{ error: string | null }> {
  const { error } = await db.rpc("refund_sale", args);

  if (error) {
    return { error: getRefundErrorMessage(error) };
  }

  await afterSuccessfulMutation("refund_sale");
  return { error: null };
}
