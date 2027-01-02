import { asNumber, toMinor, type AppDb } from "@/lib/data/db";
import { loadStoreSettings } from "@/lib/data/settings";
import { subtractMinor } from "@/lib/math";
import { getCurrencyScale } from "@/lib/money";
import { readerFor } from "@/lib/offline/reader";
import { includedTaxMinor } from "@/lib/pricing";
import { effectiveTaxRate } from "@/lib/settings/options";
import {
  lastStoreCalendarDays,
  matchesStoreDateRange,
  toStoreCalendarDate,
} from "@/lib/sales/dates";
import { refundLineTotalMinor } from "@/lib/sales/refund-math";
import { getSaleStatusLabel } from "@/lib/sales/status";
import { isMissingColumn, isMissingRelation } from "@/lib/sales/schema";
import { productQtyNumber } from "@/lib/products/stock";
import { qtyToMilli } from "@/lib/qty";
import type { DocumentStatus, PaymentMethod } from "@/types/database";

export type ReportRange = {
  from?: string;
  to?: string;
};

export type StoreKpis = {
  sales_count: number;
  sales_total_minor: number;
  refunds_total_minor: number;
  discounts_total_minor: number;
  tax_total_minor: number;
  cogs_total_minor: number;
  expenses_total_minor: number;
  receivables_minor: number;
  payables_minor: number;
  low_stock_count: number;
  gross_profit_minor: number;
  net_profit_minor: number;
  customers_count: number;
  payment_breakdown: Array<{ method: PaymentMethod | "other"; total_minor: number; count: number }>;
  revenue_series: Array<{ label: string; total_minor: number }>;
  category_sales: Array<{ name: string; total_minor: number }>;
  top_products: Array<{ name: string; qty: number; revenue_minor: number }>;
  recent_orders: Array<{
    invoice_number: string;
    customer_name: string;
    total_minor: number;
    status_label: string;
  }>;
  customer_locations: Array<{ name: string; count: number }>;
  currency_code: string;
  locale: string;
  timezone: string;
};

export const EMPTY_STORE_KPIS: StoreKpis = {
  sales_count: 0,
  sales_total_minor: 0,
  refunds_total_minor: 0,
  discounts_total_minor: 0,
  tax_total_minor: 0,
  cogs_total_minor: 0,
  expenses_total_minor: 0,
  receivables_minor: 0,
  payables_minor: 0,
  low_stock_count: 0,
  gross_profit_minor: 0,
  net_profit_minor: 0,
  customers_count: 0,
  payment_breakdown: [],
  revenue_series: [],
  category_sales: [],
  top_products: [],
  recent_orders: [],
  customer_locations: [],
  currency_code: "LYD",
  locale: "ar-LY",
  timezone: "Africa/Tripoli",
};

function inRange(
  createdAt: string | null | undefined,
  range: ReportRange | undefined,
  timeZone: string,
): boolean {
  if (!range?.from && !range?.to) {
    return true;
  }
  if (!createdAt) {
    return false;
  }
  return matchesStoreDateRange(createdAt, range.from ?? "", range.to ?? "", timeZone);
}

async function loadRefundRows(
  db: AppDb,
): Promise<Array<{ sale_id?: string; total: string | number; created_at?: string }>> {
  const refunds = await db.from("sale_refunds").select("sale_id, total, created_at").limit(2000);
  if (!refunds.error) {
    return (refunds.data ?? []) as Array<{ sale_id?: string; total: string | number; created_at?: string }>;
  }

  if (isMissingColumn(refunds.error, "created_at")) {
    const fallback = await db.from("sale_refunds").select("sale_id, total").limit(2000);
    if (!fallback.error) {
      return (fallback.data ?? []) as Array<{ sale_id?: string; total: string | number }>;
    }
  }

  if (isMissingRelation(refunds.error, "sale_refunds", refunds.status)) {
    return [];
  }

  throw new Error("تعذر تحميل مرتجعات المبيعات.");
}

export async function loadStoreKpis(remote: AppDb, range?: ReportRange): Promise<StoreKpis> {
  const db = await readerFor(remote, [
    "sales",
    "sale_refunds",
    "expenses",
    "customers",
    "suppliers",
    "products",
    "categories",
    "sale_items",
  ]);
  const store = await loadStoreSettings(db);
  const scale = getCurrencyScale(store.currency_code, store.locale);
  const taxRate = effectiveTaxRate(store);

  const salesCanonical = await db
    .from("sales")
    .select("id, invoice_number, customer_id, total, discount, status, paid_amount, payment_method, created_at")
    .order("created_at", { ascending: false })
    .limit(2000);

  const salesFallback =
    salesCanonical.error &&
    (isMissingColumn(salesCanonical.error, "paid_amount") ||
      isMissingColumn(salesCanonical.error, "discount") ||
      isMissingColumn(salesCanonical.error, "payment_method"))
      ? await db
          .from("sales")
          .select("id, invoice_number, customer_id, total, status, created_at")
          .order("created_at", { ascending: false })
          .limit(2000)
      : salesCanonical;

  if (salesFallback.error) {
    throw new Error("تعذر تحميل مؤشرات المبيعات.");
  }

  const salesRows = (salesFallback.data ?? []).filter((sale) =>
    inRange(sale.created_at, range, store.timezone),
  );
  let salesCount = 0;
  let salesTotalMinor = 0;
  let discountsTotalMinor = 0;
  let taxTotalMinor = 0;
  const revenueByDay = new Map<string, number>();
  const paymentMap = new Map<string, { total_minor: number; count: number }>();
  const includedSaleIds = new Set<string>();

  for (const sale of salesRows) {
    if (sale.status === "void" || sale.status === "draft") {
      continue;
    }
    salesCount += 1;
    includedSaleIds.add(sale.id);
    const totalMinor = toMinor(sale.total, scale);
    salesTotalMinor += totalMinor;
    discountsTotalMinor += toMinor(
      "discount" in sale ? (sale as { discount?: string | number | null }).discount : 0,
      scale,
    );
    taxTotalMinor += includedTaxMinor(totalMinor, taxRate);
    const method =
      "payment_method" in sale && typeof (sale as { payment_method?: string }).payment_method === "string"
        ? ((sale as { payment_method: string }).payment_method as PaymentMethod)
        : "other";
    const current = paymentMap.get(method) ?? { total_minor: 0, count: 0 };
    paymentMap.set(method, { total_minor: current.total_minor + totalMinor, count: current.count + 1 });
    const day = sale.created_at ? toStoreCalendarDate(sale.created_at, store.timezone) : null;
    if (day) {
      revenueByDay.set(day, (revenueByDay.get(day) ?? 0) + totalMinor);
    }
  }

  const refundRows = await loadRefundRows(db);
  let refundsTotalMinor = 0;
  for (const refund of refundRows) {
    if (!inRange(refund.created_at, range, store.timezone)) {
      continue;
    }
    refundsTotalMinor += toMinor(refund.total, scale);
  }

  const expenses = await db.from("expenses").select("amount, created_at").limit(2000);
  let expensesTotalMinor = 0;
  if (!expenses.error) {
    for (const expense of expenses.data ?? []) {
      if (!inRange(expense.created_at, range, store.timezone)) {
        continue;
      }
      expensesTotalMinor += toMinor(expense.amount, scale);
    }
  } else if (!isMissingColumn(expenses.error, "created_at")) {
    throw new Error("تعذر تحميل المصروفات.");
  } else {
    const fallbackExpenses = await db.from("expenses").select("amount").limit(2000);
    if (fallbackExpenses.error) {
      throw new Error("تعذر تحميل المصروفات.");
    }
    for (const expense of fallbackExpenses.data ?? []) {
      expensesTotalMinor += toMinor(expense.amount, scale);
    }
  }

  const customersCanonical = await db
    .from("customers")
    .select("id, name, address, balance")
    .limit(2000);
  const customers =
    customersCanonical.error && isMissingColumn(customersCanonical.error, "address")
      ? await db.from("customers").select("id, name, balance").limit(2000)
      : customersCanonical;
  let receivablesMinor = 0;
  const locationCounts = new Map<string, number>();
  const customerNameById = new Map<string, string>();
  if (!customers.error) {
    for (const customer of customers.data ?? []) {
      receivablesMinor += Math.max(0, toMinor(customer.balance, scale));
      customerNameById.set(customer.id, customer.name);
      const location =
        "address" in customer && typeof customer.address === "string"
          ? customer.address.trim() || "بدون عنوان"
          : "بدون عنوان";
      locationCounts.set(location, (locationCounts.get(location) ?? 0) + 1);
    }
  }

  const suppliers = await db.from("suppliers").select("balance").limit(2000);
  let payablesMinor = 0;
  if (!suppliers.error) {
    for (const supplier of suppliers.data ?? []) {
      payablesMinor += Math.max(0, toMinor(supplier.balance, scale));
    }
  }

  const productsPrimary = await db
    .from("products")
    .select("id, name, category_id, stock_qty, stock, quantity, min_stock_alert, is_active")
    .limit(2000);
  const products =
    productsPrimary.error && (isMissingColumn(productsPrimary.error, "stock") || isMissingColumn(productsPrimary.error, "quantity"))
      ? await db
          .from("products")
          .select("id, name, category_id, stock_qty, min_stock_alert, is_active")
          .limit(2000)
      : productsPrimary;
  let lowStock = 0;
  const productNameById = new Map<string, string>();
  const productCategoryById = new Map<string, string | null>();
  if (!products.error) {
    for (const product of products.data ?? []) {
      productNameById.set(product.id, product.name);
      productCategoryById.set(product.id, product.category_id);
      if (!product.is_active) {
        continue;
      }
      if (productQtyNumber(product) <= asNumber(product.min_stock_alert)) {
        lowStock += 1;
      }
    }
  }

  const categories = await db.from("categories").select("id, name").limit(500);
  const categoryNameById = new Map<string, string>();
  if (!categories.error) {
    for (const category of categories.data ?? []) {
      categoryNameById.set(category.id, category.name);
    }
  }

  const saleItemsCanonical = await db
    .from("sale_items")
    .select("sale_id, product_id, qty, line_total, unit_cost, refunded_qty")
    .limit(4000);
  const saleItemsMissingRefunded =
    saleItemsCanonical.error && isMissingColumn(saleItemsCanonical.error, "refunded_qty")
      ? await db.from("sale_items").select("sale_id, product_id, qty, line_total, unit_cost").limit(4000)
      : saleItemsCanonical;
  const saleItemsMissingCost =
    saleItemsMissingRefunded.error && isMissingColumn(saleItemsMissingRefunded.error, "unit_cost")
      ? await db.from("sale_items").select("sale_id, product_id, qty, line_total").limit(4000)
      : saleItemsMissingRefunded;
  const saleItems =
    saleItemsMissingCost.error && isMissingColumn(saleItemsMissingCost.error, "line_total")
      ? await db.from("sale_items").select("sale_id, product_id, qty, total").limit(4000)
      : saleItemsMissingCost.error && isMissingColumn(saleItemsMissingCost.error, "sale_id")
        ? await db.from("sale_items").select("product_id, qty, line_total").limit(4000)
        : saleItemsMissingCost;

  const productSales = new Map<string, { qty: number; revenue_minor: number }>();
  const categorySales = new Map<string, number>();
  let cogsTotalMinor = 0;
  if (!saleItems.error) {
    for (const item of (saleItems.data ?? []) as Array<{
      sale_id?: string;
      product_id: string;
      qty: string | number;
      refunded_qty?: string | number | null;
      line_total?: string | number | null;
      total?: string | number | null;
      unit_cost?: string | number | null;
    }>) {
      const saleId = item.sale_id ?? "";
      if (saleId && !includedSaleIds.has(saleId)) {
        continue;
      }
      const qty = asNumber(item.qty);
      const refundedQty = asNumber(item.refunded_qty);
      const netQty = Math.max(0, qty - refundedQty);
      const rawTotal = item.line_total ?? item.total ?? 0;
      const revenue = toMinor(rawTotal ?? 0, scale);
      const unitCost = toMinor(item.unit_cost, scale);
      cogsTotalMinor += refundLineTotalMinor(unitCost, qtyToMilli(netQty));
      const current = productSales.get(item.product_id) ?? { qty: 0, revenue_minor: 0 };
      productSales.set(item.product_id, {
        qty: current.qty + netQty,
        revenue_minor: current.revenue_minor + revenue,
      });
      const categoryId = productCategoryById.get(item.product_id);
      const categoryName = categoryId
        ? (categoryNameById.get(categoryId) ?? "بدون تصنيف")
        : "بدون تصنيف";
      categorySales.set(categoryName, (categorySales.get(categoryName) ?? 0) + revenue);
    }
  }

  const seriesDays =
    range?.from && range?.to
      ? lastStoreCalendarDays(
          Math.min(62, Math.max(1, calendarSpan(range.from, range.to))),
          store.timezone,
          new Date(`${range.to}T12:00:00.000Z`),
        ).filter((day) => day >= range.from! && day <= range.to!)
      : lastStoreCalendarDays(14, store.timezone);

  const netSalesMinor = subtractMinor(salesTotalMinor, refundsTotalMinor);
  const grossProfitMinor = subtractMinor(netSalesMinor, cogsTotalMinor);

  return {
    sales_count: salesCount,
    sales_total_minor: salesTotalMinor,
    refunds_total_minor: refundsTotalMinor,
    discounts_total_minor: discountsTotalMinor,
    tax_total_minor: taxTotalMinor,
    cogs_total_minor: cogsTotalMinor,
    expenses_total_minor: expensesTotalMinor,
    receivables_minor: receivablesMinor,
    payables_minor: payablesMinor,
    low_stock_count: lowStock,
    gross_profit_minor: grossProfitMinor,
    net_profit_minor: subtractMinor(grossProfitMinor, expensesTotalMinor),
    customers_count: customers.data?.length ?? 0,
    payment_breakdown: [...paymentMap.entries()]
      .map(([method, stats]) => ({
        method: method as PaymentMethod | "other",
        total_minor: stats.total_minor,
        count: stats.count,
      }))
      .sort((left, right) => right.total_minor - left.total_minor),
    revenue_series: seriesDays.map((day) => ({
      label: day.slice(5),
      total_minor: revenueByDay.get(day) ?? 0,
    })),
    category_sales: [...categorySales.entries()]
      .map(([name, total_minor]) => ({ name, total_minor }))
      .sort((left, right) => right.total_minor - left.total_minor)
      .slice(0, 5),
    top_products: [...productSales.entries()]
      .map(([productId, stats]) => ({
        name: productNameById.get(productId) ?? "صنف غير متاح",
        qty: stats.qty,
        revenue_minor: stats.revenue_minor,
      }))
      .sort((left, right) => right.revenue_minor - left.revenue_minor)
      .slice(0, 5),
    recent_orders: salesRows
      .filter((sale) => sale.status !== "void" && sale.status !== "draft")
      .slice(0, 5)
      .map((sale) => ({
        invoice_number: sale.invoice_number,
        customer_name: sale.customer_id
          ? (customerNameById.get(sale.customer_id) ?? "عميل")
          : "بدون عميل",
        total_minor: toMinor(sale.total, scale),
        status_label: getSaleStatusLabel(sale.status as DocumentStatus),
      })),
    customer_locations: [...locationCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((left, right) => right.count - left.count)
      .slice(0, 5),
    currency_code: store.currency_code,
    locale: store.locale,
    timezone: store.timezone,
  };
}

function calendarSpan(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return 14;
  }
  return Math.round((end - start) / 86_400_000) + 1;
}
