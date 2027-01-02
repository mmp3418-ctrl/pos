import { toMinor, type AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import { getCurrencyScale, minorToDecimalString, parseMoneyInput } from "@/lib/money";
import { loadStoreSettings } from "@/lib/data/settings";
import { expectedCashMinor } from "@/lib/math";
import { submitOperation } from "@/lib/offline/engine";
import { hasMirror } from "@/lib/offline/mirror";
import { readerFor } from "@/lib/offline/reader";
import { loadOpenShift as readOpenShift, openShift } from "@/lib/pos/shifts";
import { isMissingColumn, isMissingRelation } from "@/lib/sales/schema";

export { openShift };

export async function loadOpenShift(db: AppDb, userId: string, options?: { localOnly?: boolean }) {
  return readOpenShift(await readerFor(db, ["shifts"], options), userId);
}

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
  const local = await submitOperation(
    (id, at) => ({
      kind: "shift_open",
      payload: { id, user_id: userId, opening_cash: openingCash, opened_at: at },
    }),
    { standalone: true },
  );
  if (local) {
    if (local.item?.kind !== "shift_open") {
      return { shift: null, error: local.error };
    }
    const { id, opened_at } = local.item.payload;
    const synced = local.item.result?.shift_id;
    return { shift: { id: typeof synced === "string" ? synced : id, opened_at, status: "open" as const }, error: null };
  }

  const result = await openShift(db, userId, openingCash);
  if (result.shift) {
    await afterSuccessfulMutation("open_shift");
  }
  return result;
}

export async function loadLiveShift(
  remote: AppDb,
  userId: string,
  currency: string,
  locale: string,
): Promise<LiveShift | null> {
  return (await readLiveShift(remote, userId, currency, locale)) ?? null;
}

/** Undefined when the shift could not be read. */
export async function readLiveShift(
  remote: AppDb,
  userId: string,
  currency: string,
  locale: string,
  options?: { localOnly?: boolean },
): Promise<LiveShift | null | undefined> {
  if (options?.localOnly && !(await hasMirror())) {
    return undefined;
  }
  const db = await readerFor(remote, ["shifts", "sales", "expenses", "sale_refunds", "payments"], options);
  const { shift, error } = await readOpenShift(db, userId);
  if (error) {
    return undefined;
  }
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
    .select("id, paid_amount, payment_method, status")
    .eq("shift_id", shift.id);

  const salesFallback =
    salesCanonical.error && isMissingColumn(salesCanonical.error, "shift_id")
      ? { data: [], error: null }
      : salesCanonical;

  let cashSalesMinor = 0;
  const saleIds: string[] = [];
  for (const sale of salesFallback.data ?? []) {
    if (sale.status === "void" || sale.status === "draft") {
      continue;
    }
    if ("id" in sale && typeof sale.id === "string") {
      saleIds.push(sale.id);
    }
    if (sale.payment_method === "cash") {
      cashSalesMinor += toMinor(sale.paid_amount, scale);
    } else if (sale.payment_method === "mixed") {
      const cashPaid =
        "cash_paid" in sale && (sale as { cash_paid?: string | number | null }).cash_paid != null
          ? (sale as { cash_paid?: string | number | null }).cash_paid
          : sale.paid_amount;
      cashSalesMinor += toMinor(cashPaid, scale);
    }
  }

  let cashRefundsMinor = 0;
  if (saleIds.length > 0) {
    const refundsCanonical = await db.from("sale_refunds").select("sale_id, cash_refund").in("sale_id", saleIds);
    const refunds =
      refundsCanonical.error && isMissingColumn(refundsCanonical.error, "cash_refund")
        ? await db.from("sale_refunds").select("sale_id, total").in("sale_id", saleIds)
        : refundsCanonical;
    if (!refunds.error) {
      for (const refund of refunds.data ?? []) {
        const cash =
          "cash_refund" in refund && refund.cash_refund != null
            ? refund.cash_refund
            : "total" in refund
              ? refund.total
              : 0;
        cashRefundsMinor += toMinor(cash, scale);
      }
    } else if (!isMissingRelation(refunds.error, "sale_refunds", refunds.status)) {
      cashRefundsMinor = 0;
    }
  }

  let cashCollectionsMinor = 0;
  const paymentsCanonical = await db
    .from("payments")
    .select("amount, payment_method, direction, customer_id, created_at")
    .eq("direction", "in");
  const payments =
    paymentsCanonical.error &&
    (isMissingColumn(paymentsCanonical.error, "direction") ||
      isMissingColumn(paymentsCanonical.error, "customer_id"))
      ? await db.from("payments").select("*")
      : paymentsCanonical;
  if (!payments.error) {
    for (const payment of (payments.data ?? []) as Array<{
      amount?: string | number | null;
      payment_method?: string | null;
      direction?: string | null;
      customer_id?: string | null;
      entity_type?: string | null;
      entity_id?: string | null;
      created_at?: string | null;
    }>) {
      const customerId =
        payment.customer_id ||
        (payment.entity_type === "customer" ? payment.entity_id : null);
      const inbound = payment.direction == null || payment.direction === "in";
      if (
        inbound &&
        payment.payment_method === "cash" &&
        customerId &&
        payment.created_at &&
        payment.created_at >= shift.opened_at
      ) {
        cashCollectionsMinor += toMinor(payment.amount, scale);
      }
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
      cashRefundsMinor,
      cashCollectionsMinor,
    }),
  };
}

export async function closeShift(
  db: AppDb,
  input: { shiftId: string; closingCash: string; notes?: string | null },
): Promise<{ error: string | null }> {
  const store = await loadStoreSettings(await readerFor(db, [], { localOnly: true }));
  const scale = getCurrencyScale(store.currency_code, store.locale);
  const closingMinor = parseMoneyInput(input.closingCash, scale);
  if (closingMinor === null || closingMinor < 0) {
    return { error: "أدخل نقد الإغلاق الفعلي." };
  }

  const local = await submitOperation((_id, at, { tables, meta }) => {
    const shift = tables.shifts.get(meta.ids[input.shiftId] ?? input.shiftId);
    return {
      kind: "shift_close",
      payload: {
        id: input.shiftId,
        client_sync_id: String(shift?.client_sync_id ?? input.shiftId),
        user_id: String(shift?.cashier_id ?? ""),
        opening_cash: String(shift?.opening_cash ?? "0"),
        closing_cash: minorToDecimalString(closingMinor, scale),
        closed_at: at,
        notes: input.notes ?? null,
      },
    };
  });
  if (local) {
    return { error: local.error };
  }

  const { error } = await db.rpc("close_shift", {
    p_shift_id: input.shiftId,
    p_closing_cash: minorToDecimalString(closingMinor, scale),
    p_notes: input.notes ?? null,
  });

  if (error) {
    if (error.code === "PGRST202" || error.message.includes("close_shift")) {
      return {
        error: "إغلاق الوردية غير متاح حاليًا. يلزم تحديث قاعدة البيانات (009).",
      };
    }

    return { error: error.message.replace(/^.*ERROR:\s*/i, "") };
  }

  await afterSuccessfulMutation("close_shift");
  return { error: null };
}
