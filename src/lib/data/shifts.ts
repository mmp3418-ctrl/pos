import { toMinor, type AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import { getCurrencyScale, minorToDecimalString, parseMoneyInput } from "@/lib/money";
import { loadStoreSettings } from "@/lib/data/settings";
import { expectedCashMinor } from "@/lib/math";
import { loadOpenShift, openShift } from "@/lib/pos/shifts";
import { isMissingColumn } from "@/lib/sales/schema";

export { loadOpenShift, openShift };

export type LiveShift = {
  id: string;
  opened_at: string;
  status: "open" | "closed";
  opening_cash_minor: number;
  cash_sales_minor: number;
  cash_expenses_minor: number;
  expected_cash_minor: number;
};

export async function openCashierShift(
  db: AppDb,
  userId: string,
  openingCash: string,
) {
  const result = await openShift(db, userId, openingCash);
  if (result.shift) {
    await afterSuccessfulMutation("open_shift");
  }
  return result;
}

export async function loadLiveShift(
  db: AppDb,
  userId: string,
  currency: string,
  locale: string,
): Promise<LiveShift | null> {
  const { shift } = await loadOpenShift(db, userId);
  if (!shift) {
    return null;
  }

  const scale = getCurrencyScale(currency, locale);
  const opening = await db
    .from("shifts")
    .select("opening_cash")
    .eq("id", shift.id)
    .maybeSingle();

  const openingMinor = toMinor(opening.data?.opening_cash, scale);

  const salesCanonical = await db
    .from("sales")
    .select("paid_amount, payment_method, status")
    .eq("shift_id", shift.id);

  const salesFallback =
    salesCanonical.error && isMissingColumn(salesCanonical.error, "shift_id")
      ? { data: [], error: null }
      : salesCanonical;

  let cashSalesMinor = 0;
  for (const sale of salesFallback.data ?? []) {
    if (sale.status === "void" || sale.status === "draft") {
      continue;
    }
    if (sale.payment_method === "cash" || sale.payment_method === "mixed") {
      cashSalesMinor += toMinor(sale.paid_amount, scale);
    }
  }

  const expenses = await db
    .from("expenses")
    .select("amount")
    .eq("shift_id", shift.id);

  let cashExpensesMinor = 0;
  if (!expenses.error) {
    for (const expense of expenses.data ?? []) {
      cashExpensesMinor += toMinor(expense.amount, scale);
    }
  } else if (isMissingColumn(expenses.error, "shift_id")) {
    cashExpensesMinor = 0;
  }

  return {
    id: shift.id,
    opened_at: shift.opened_at,
    status: shift.status,
    opening_cash_minor: openingMinor,
    cash_sales_minor: cashSalesMinor,
    cash_expenses_minor: cashExpensesMinor,
    expected_cash_minor: expectedCashMinor({
      openingCashMinor: openingMinor,
      cashSalesMinor,
      cashExpensesMinor,
    }),
  };
}

export async function closeShift(
  db: AppDb,
  input: { shiftId: string; closingCash: string; notes?: string | null },
): Promise<{ error: string | null }> {
  const store = await loadStoreSettings(db);
  const scale = getCurrencyScale(store.currency_code, store.locale);
  const closingMinor = parseMoneyInput(input.closingCash, scale);
  if (closingMinor === null || closingMinor < 0) {
    return { error: "أدخل نقد الإغلاق الفعلي." };
  }

  const { error } = await db.rpc("close_shift", {
    p_shift_id: input.shiftId,
    p_closing_cash: minorToDecimalString(closingMinor, scale),
    p_notes: input.notes ?? null,
  });

  if (error) {
    if (error.code === "PGRST202" || error.message.includes("close_shift")) {
      return {
        error: "دالة إغلاق الوردية غير موجودة. نفّذ ترحيل 009_ops_sync ثم أعد المحاولة.",
      };
    }

    return { error: error.message.replace(/^.*ERROR:\s*/i, "") };
  }

  await afterSuccessfulMutation("close_shift");
  return { error: null };
}
