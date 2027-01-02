import { flushPendingExpenses } from "@/lib/ops/expenses";
import { flushPendingReturns } from "@/lib/ops/returns";
import { flushPendingSales } from "@/lib/pos/sales";

export async function flushPendingOps(): Promise<void> {
  await flushPendingSales();
  await flushPendingReturns();
  await flushPendingExpenses();
}
