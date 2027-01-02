import { flushPendingExpenses } from "@/lib/ops/expenses";
import { flushPendingReturns } from "@/lib/ops/returns";
import { flushPendingSales } from "@/lib/pos/sales";
import { flushPendingCatalog } from "@/lib/products/catalog";
import { flushStoreSettings } from "@/lib/settings/rpc";

export async function flushPendingOps(): Promise<void> {
  await flushPendingCatalog();
  await flushPendingSales();
  await flushPendingReturns();
  await flushPendingExpenses();
  await flushStoreSettings();
}
