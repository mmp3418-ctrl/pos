import type { AppDb } from "@/lib/data/db";
import { loadStoreSettings } from "@/lib/data/settings";
import { getCurrencyScale, majorToMinor } from "@/lib/money";
import { calendarDaysBetween, toStoreCalendarDate } from "@/lib/sales/dates";
import { isMissingColumn } from "@/lib/sales/schema";

import type { CustomerRow, CustomersStore } from "./types";

function asNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    return Number(value);
  }

  return 0;
}

type CustomerQueryRow = {
  id: string;
  name: string;
  phone: string | null;
  address?: string | null;
  notes?: string | null;
  balance: string | number;
  is_active?: boolean | null;
  created_at: string;
};

export async function loadCustomersModule(supabase: AppDb): Promise<{
  store: CustomersStore;
  customers: CustomerRow[];
}> {

  const storeRow = await loadStoreSettings(supabase);
  const currency = storeRow?.currency_code ?? "LYD";
  const locale = storeRow?.locale ?? "ar-LY";
  const scale = getCurrencyScale(currency, locale);

  const canonical = await supabase
    .from("customers")
    .select("id, name, phone, address, notes, balance, is_active, created_at")
    .order("name")
    .limit(1000);

  const fallback =
    canonical.error &&
    (isMissingColumn(canonical.error, "is_active") ||
      isMissingColumn(canonical.error, "address") ||
      isMissingColumn(canonical.error, "notes"))
      ? await supabase
          .from("customers")
          .select("id, name, phone, balance, created_at")
          .order("name")
          .limit(1000)
      : null;

  const customersResult = fallback ?? canonical;

  if (customersResult.error) {
    throw new Error("تعذر تحميل العملاء.");
  }

  const rows = (customersResult.data ?? []) as CustomerQueryRow[];
  const unpaidCanonical = await supabase
    .from("sales")
    .select("customer_id, remaining_amount, paid_amount, total, created_at, status")
    .limit(2000);
  const unpaid =
    unpaidCanonical.error && isMissingColumn(unpaidCanonical.error, "remaining_amount")
      ? await supabase
          .from("sales")
          .select("customer_id, paid_amount, total, created_at, status")
          .limit(2000)
      : unpaidCanonical;
  const oldestUnpaid = new Map<string, string>();
  if (!unpaid.error) {
    for (const sale of unpaid.data ?? []) {
      const remainingValue =
        "remaining_amount" in sale
          ? (sale as { remaining_amount?: string | number | null }).remaining_amount
          : null;
      const remaining =
        remainingValue != null
          ? asNumber(remainingValue)
          : Math.max(0, asNumber(sale.total) - asNumber(sale.paid_amount));
      if (
        !sale.customer_id ||
        sale.status === "void" ||
        sale.status === "draft" ||
        remaining <= 0
      ) {
        continue;
      }
      const current = oldestUnpaid.get(sale.customer_id);
      if (!current || sale.created_at < current) {
        oldestUnpaid.set(sale.customer_id, sale.created_at);
      }
    }
  }
  const today = toStoreCalendarDate(new Date().toISOString(), storeRow?.timezone ?? "Africa/Tripoli");

  return {
    store: {
      store_name: storeRow?.store_name ?? "متجر المنظومة",
      currency_code: currency,
      locale,
      timezone: storeRow?.timezone ?? "Africa/Tripoli",
    },
    customers: rows.map((customer) => ({
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      address: customer.address ?? null,
      notes: customer.notes ?? null,
      balance_minor: majorToMinor(asNumber(customer.balance), scale),
      is_active: customer.is_active ?? true,
      created_at: customer.created_at,
      oldest_unpaid_at: oldestUnpaid.get(customer.id) ?? null,
      aging_days: (() => {
        const oldest = oldestUnpaid.get(customer.id);
        const day = oldest
          ? toStoreCalendarDate(oldest, storeRow?.timezone ?? "Africa/Tripoli")
          : null;
        return day && today ? calendarDaysBetween(day, today) : 0;
      })(),
    })),
  };
}
